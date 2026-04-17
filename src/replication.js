const axios = require('axios');
const db = require('./db');

let PEER_REGIONS = process.env.PEER_REGIONS 
  ? process.env.PEER_REGIONS.split(',') 
  : [];

function setPeerRegions(regions) {
  PEER_REGIONS = regions;
}

async function replicateToPeers() {
  if (PEER_REGIONS.length === 0) return;

  try {
    const { rows } = await db.query('SELECT * FROM incidents');
    if (rows.length === 0) return;

    for (const peerUrl of PEER_REGIONS) {
      for (const incident of rows) {
        try {
          await axios.post(`${peerUrl}/internal/replicate`, incident, { timeout: 2000 });
        } catch (err) {
          // Ignore errors, retry next tick
        }
      }
    }
  } catch (err) {
    console.error('Replication fetch error:', err);
  }
}

function startReplication() {
  setInterval(replicateToPeers, 3000); // Replicate every 3 seconds
}

module.exports = { startReplication, setPeerRegions };
