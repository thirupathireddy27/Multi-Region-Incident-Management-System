#!/bin/bash

echo "Starting partition simulation..."
echo "Waiting for services to be ready..."
sleep 5 # Ensure containers are up

# 1. Create Incident in US
echo "1. Creating incident in US region..."
RESPONSE=$(curl -s -X POST http://localhost:8001/incidents \
  -H "Content-Type: application/json" \
  -d '{"title":"Network Outage","description":"Switches down","severity":"HIGH"}')

INCIDENT_ID=$(echo $RESPONSE | jq -r '.id')
echo "Created Incident ID: $INCIDENT_ID"
echo "US Initial View:"
echo $RESPONSE | jq '.'

# 2. Wait for replication to EU
echo "2. Waiting 5s for replication to EU..."
sleep 5
echo "EU View after replication:"
curl -s http://localhost:8002/incidents/$INCIDENT_ID | jq '.'

# 3. Simulate Partition (Disable replication on US and EU)
echo "3. Simulating partition..."
curl -s -X POST http://localhost:8001/internal/config -H "Content-Type: application/json" -d '{"peers":[]}' > /dev/null
curl -s -X POST http://localhost:8002/internal/config -H "Content-Type: application/json" -d '{"peers":[]}' > /dev/null
echo "Partition activated between regions."

# 4. Concurrent Updates
echo "4. Updating US Incident..."
curl -s -X PUT http://localhost:8001/incidents/$INCIDENT_ID \
  -H "Content-Type: application/json" \
  -d "{\"status\":\"ACKNOWLEDGED\",\"vector_clock\":{\"us\":1,\"local\":1,\"eu\":0,\"apac\":0}}" > /dev/null

echo "4. Updating EU Incident concurrently..."
# EU has standard clock {"us":1,"local":1,"eu":0,"apac":0} before we update
# But wait, local could be different if we tracked 'local'. 
# Our API initializes vector_clock with {"us":1,"local":1}. Wait.
# Let's just fetch the current clock to do a valid PUT.
US_VC=$(curl -s http://localhost:8001/incidents/$INCIDENT_ID | jq -c '.vector_clock')
EU_VC=$(curl -s http://localhost:8002/incidents/$INCIDENT_ID | jq -c '.vector_clock')

curl -s -X PUT http://localhost:8001/incidents/$INCIDENT_ID \
  -H "Content-Type: application/json" \
  -d "{\"status\":\"ACKNOWLEDGED\",\"vector_clock\":${US_VC}}" > /dev/null

curl -s -X PUT http://localhost:8002/incidents/$INCIDENT_ID \
  -H "Content-Type: application/json" \
  -d "{\"status\":\"INVESTIGATING\",\"vector_clock\":${EU_VC}}" > /dev/null

echo "US is now ACKNOWLEDGED, EU is now INVESTIGATING."

# 5. Restore Partition
echo "5. Restoring partition..."
curl -s -X POST http://localhost:8001/internal/config -H "Content-Type: application/json" -d '{"peers":["http://region-eu:8000","http://region-apac:8000"]}' > /dev/null
curl -s -X POST http://localhost:8002/internal/config -H "Content-Type: application/json" -d '{"peers":["http://region-us:8000","http://region-apac:8000"]}' > /dev/null

# 6. Wait for Replication
echo "6. Waiting 5s for replication to merge..."
sleep 5

# 7. Observe Conflict
echo "7. Observing Conflict in EU region:"
curl -s http://localhost:8002/incidents/$INCIDENT_ID | jq '.'

echo "Simulation Complete."
