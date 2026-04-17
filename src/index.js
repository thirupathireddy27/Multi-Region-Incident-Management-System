const express = require('express');
const db = require('./db');
const vc = require('./vectorClock');
const { startReplication, setPeerRegions } = require('./replication');

const app = express();
app.use(express.json());

const LOCAL_REGION = process.env.LOCAL_REGION || 'local';

// Health check
app.get('/health', (req, res) => res.send('OK'));

// Create Incident
app.post('/incidents', async (req, res) => {
  const { title, description, severity } = req.body;
  const initialClock = { [LOCAL_REGION]: 1, us: 0, eu: 0, apac: 0 };
  initialClock[LOCAL_REGION] = 1;

  try {
    const result = await db.query(
      `INSERT INTO incidents (title, description, status, severity, vector_clock) 
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [title, description, 'OPEN', severity, initialClock]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get Incident
app.get('/incidents/:id', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM incidents WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    res.status(200).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update Incident
app.put('/incidents/:id', async (req, res) => {
  const incidentId = req.params.id;
  const incomingData = req.body;
  const incomingClock = incomingData.vector_clock;
  
  if (!incomingClock) {
    return res.status(400).json({ error: 'vector_clock is required' });
  }

  try {
    const localResult = await db.query('SELECT * FROM incidents WHERE id = $1', [incidentId]);
    if (localResult.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const localIncident = localResult.rows[0];

    const cmp = vc.compare(incomingClock, localIncident.vector_clock);
    if (cmp === vc.BEFORE) {
      return res.status(409).json({ error: 'Conflict: Stale update' });
    }

    const nextClock = vc.increment(localIncident.vector_clock, LOCAL_REGION);
    
    // allow fields to be updated
    const status = incomingData.status || localIncident.status;
    const severity = incomingData.severity || localIncident.severity;
    const assigned_team = incomingData.assigned_team !== undefined ? incomingData.assigned_team : localIncident.assigned_team;

    const result = await db.query(
      `UPDATE incidents 
       SET status = $1, severity = $2, assigned_team = $3, vector_clock = $4, updated_at = NOW() 
       WHERE id = $5 RETURNING *`,
      [status, severity, assigned_team, nextClock, incidentId]
    );
    res.status(200).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Internal Replicate
app.post('/internal/replicate', async (req, res) => {
  const incomingIncident = req.body;
  
  try {
    const localResult = await db.query('SELECT * FROM incidents WHERE id = $1', [incomingIncident.id]);
    
    if (localResult.rows.length === 0) {
      // Just insert if doesn't exist
      await db.query(
        `INSERT INTO incidents (id, title, description, status, severity, assigned_team, vector_clock, version_conflict, updated_at) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [
          incomingIncident.id, incomingIncident.title, incomingIncident.description, 
          incomingIncident.status, incomingIncident.severity, incomingIncident.assigned_team, 
          incomingIncident.vector_clock, incomingIncident.version_conflict || false
        ]
      );
      return res.status(200).send();
    }

    const localIncident = localResult.rows[0];
    const cmp = vc.compare(incomingIncident.vector_clock, localIncident.vector_clock);

    if (cmp === vc.BEFORE || cmp === vc.EQUAL) {
      return res.status(200).send(); // Ignore stale updates
    } 
    
    let mergedClock = vc.merge(incomingIncident.vector_clock, localIncident.vector_clock);
    
    if (cmp === vc.AFTER) {
      await db.query(
        `UPDATE incidents 
         SET title=$1, description=$2, status=$3, severity=$4, assigned_team=$5, vector_clock=$6, updated_at=NOW() 
         WHERE id = $7`,
        [
          incomingIncident.title, incomingIncident.description, 
          incomingIncident.status, incomingIncident.severity, incomingIncident.assigned_team, 
          mergedClock, incomingIncident.id
        ]
      );
    } else if (cmp === vc.CONCURRENT) {
      await db.query(
        `UPDATE incidents 
         SET vector_clock = $1, version_conflict = true, updated_at = NOW() 
         WHERE id = $2`,
        [mergedClock, localIncident.id]
      );
    }
    
    res.status(200).send();
  } catch (err) {
    console.error('Replication error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Resolve Conflict
app.post('/incidents/:id/resolve', async (req, res) => {
  const incidentId = req.params.id;
  const { status, assigned_team } = req.body;

  try {
    const localResult = await db.query('SELECT * FROM incidents WHERE id = $1', [incidentId]);
    if (localResult.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    
    const localIncident = localResult.rows[0];
    if (!localIncident.version_conflict) {
      return res.status(400).json({ error: 'Incident is not in a conflicted state' });
    }

    const nextClock = vc.increment(localIncident.vector_clock, LOCAL_REGION);

    const newStatus = status || localIncident.status;
    const newTeam = assigned_team !== undefined ? assigned_team : localIncident.assigned_team;

    const result = await db.query(
      `UPDATE incidents 
       SET status = $1, assigned_team = $2, vector_clock = $3, version_conflict = false, updated_at = NOW() 
       WHERE id = $4 RETURNING *`,
      [newStatus, newTeam, nextClock, incidentId]
    );

    res.status(200).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update Peer Regions (for partition simulation)
app.post('/internal/config', (req, res) => {
  const { peers } = req.body;
  if (Array.isArray(peers)) {
    setPeerRegions(peers);
    res.status(200).json({ message: 'Peers updated' });
  } else {
    res.status(400).json({ error: 'peers array required' });
  }
});

const port = process.env.PORT || 8000;

db.initDB().then(() => {
  app.listen(port, () => {
    console.log(`Region ${LOCAL_REGION} started on port ${port}`);
    startReplication();
  });
});
