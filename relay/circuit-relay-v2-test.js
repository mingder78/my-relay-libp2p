import { createLibp2p } from 'libp2p';
import { ping } from '@libp2p/ping';
import { webSockets } from '@libp2p/websockets';
import { noise } from "@chainsafe/libp2p-noise"
import { yamux } from '@chainsafe/libp2p-yamux'
import { kadDHT, removePublicAddressesMapper } from '@libp2p/kad-dht';
import { bootstrap } from '@libp2p/bootstrap';
import { circuitRelayServer, circuitRelayTransport } from '@libp2p/circuit-relay-v2';
import { identify } from '@libp2p/identify';
import { multiaddr } from '@multiformats/multiaddr';

// Configuration for the relay node
const relayConfig = {
  transports: [webSockets(), circuitRelayTransport()],
  streamMuxers: [yamux()],
  connectionEncryption: [noise()],
  peerDiscovery: [], // No bootstrap for relay itself
  services: {
    relay: circuitRelayServer({
      reservations: {
        maxReservations: 100,
        reservationTtl: 60 * 1000,
      },
    }),
    dht: kadDHT({
      protocol: '/ipfs/kad/1.0.0',
      peerInfoMapper: removePublicAddressesMapper,
      clientMode: false
    }),
    identify: identify(),
    ping: ping()
  },
  addresses: {
    listen: ['/ip4/0.0.0.0/tcp/0/ws'], // Listen on a random port for WebSockets
  },
};

// Configuration for the client node behind NAT
const createClientConfig = (bootstrapAddr) => ({
  transports: [webSockets(), circuitRelayTransport()],
  streamMuxers: [yamux()],
  connectionEncryption: [noise()],
  peerDiscovery: [
    bootstrap({
      list: [bootstrapAddr],
    }),
  ],
  services: {
    dht: kadDHT({
      protocol: '/ipfs/kad/1.0.0',
      peerInfoMapper: removePublicAddressesMapper,
      clientMode: false
    }),
    identify: identify(),
    ping: ping()
  },
});

// Configuration for the discoverer node
const createDiscovererConfig = (bootstrapAddr) => ({
  transports: [webSockets(), circuitRelayTransport()],
  streamMuxers: [yamux()],
  connectionEncryption: [noise()],
  peerDiscovery: [
    bootstrap({
      list: [bootstrapAddr],
    }),
  ],
  services: {
    dht: kadDHT({
      protocol: '/ipfs/kad/1.0.0',
      peerInfoMapper: removePublicAddressesMapper,
      clientMode: false
    }),
    identify: identify(),
    ping: ping()
  },
});

// Main function to run the test
async function main() {
  try {
    // Create and start the relay node
    const relayNode = await createLibp2p(relayConfig);
console.log(relayNode.services.dht)
    await relayNode.start();
    const relayPeerId = relayNode.peerId.toString();
    console.log(`Relay node started with Peer ID: ${relayPeerId}`);

    // Get relay's WebSockets multiaddress
    const relayMultiaddr = relayNode.getMultiaddrs().find(ma => ma.toString().includes('/ws'));

    if (!relayMultiaddr) {
      throw new Error('No WebSockets multiaddress found for relay');
    }
    const relayAddrWithPeerId = `${relayMultiaddr}/p2p/${relayPeerId}`;
    console.log(`Relay multiaddress: ${relayAddrWithPeerId}`);

    // Create the client node with relay as bootstrap
    const clientNode = await createLibp2p(createClientConfig(relayAddrWithPeerId));
    await clientNode.start();
    const clientPeerId = clientNode.peerId.toString();
    console.log(`Client node started with Peer ID: ${clientPeerId}`);

    // Wait for the client to connect to the relay
    await new Promise(resolve => setTimeout(resolve, 2000));
    console.log(`Client multiaddresses: ${clientNode.getMultiaddrs().join(', ')}`);

    // Advertise client's relay-based multiaddress in the DHT
    const clientRelayAddr = `${relayAddrWithPeerId}/p2p-circuit/p2p/${clientPeerId}`;
    await clientNode.services.dht.put(`/ipns/${clientPeerId}`, Buffer.from(clientRelayAddr));

// Node 2: Query the value
const retrievedValue = await clientNode.services.dht.get(`/ipns/${clientPeerId}`);
console.log('Node 2 retrieved value:', retrievedValue);


    console.log(`💩 Client advertised relay address: ${clientRelayAddr}`);

    // Create the discoverer node with relay as bootstrap
    const discovererNode = await createLibp2p(createDiscovererConfig(relayAddrWithPeerId));
    await discovererNode.start();
    const discovererPeerId = discovererNode.peerId.toString();
    console.log(`Discoverer node started with Peer ID: ${discovererPeerId}`);

    // Discover the client via the DHT
    console.log(`💩    💩 Discoverer searching for client Peer ID: ${clientPeerId}`);
console.log(discovererNode.services.dht)
    const provider = await discovererNode.services.dht.findProviders(`/ipns/${clientPeerId}`);
    let discoveredAddr;
    console.log(provider)
    for await (const prov of provider) {
    console.log('prov', prov)
      discoveredAddr = prov.multiaddrs.find(ma => ma.toString().includes('/p2p-circuit'));
      if (discoveredAddr) break;
    }

    if (!discoveredAddr) {
      throw new Error('Failed to discover client’s relay address');
    }
    console.log(`Discovered client address: ${discoveredAddr}`);

console.log(discovererNode)
    // Dial the client via the relay
    const stream = await discovererNode.dialProtocol(discoveredAddr, '/chat/1.0.0');
    console.log('Connected to client via relay!');

    // Send a test message
    const message = Buffer.from('Hello from discoverer!');
    await stream.sink([message]);
    console.log('Sent test message to client');

    // Listen for messages from the client
    clientNode.handle('/chat/1.0.0', async ({ stream }) => {
      for await (const data of stream.source) {
        console.log(`Client received message: ${data.toString()}`);
      }
    });

    // Cleanup after 10 seconds
    setTimeout(async () => {
      await discovererNode.stop();
      await clientNode.stop();
      await relayNode.stop();
      console.log('All nodes stopped');
    }, 10000);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

// Run the test
main();
