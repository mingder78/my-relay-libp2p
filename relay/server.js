import { createLibp2p } from "libp2p"
import { ping } from '@libp2p/ping';
import { webSockets } from "@libp2p/websockets"
import { noise } from "@chainsafe/libp2p-noise"
import { yamux } from "@chainsafe/libp2p-yamux"
import { circuitRelayServer, circuitRelayTransport } from '@libp2p/circuit-relay-v2';
import { identify } from '@libp2p/identify';


const main = async () => {
    console.log("Relay start:")
    const node = await createLibp2p({
        transports: [webSockets(), circuitRelayTransport()],
        connectionEncryption: [noise()],
        streamMuxers: [yamux()],
        services: {
            relay: circuitRelayServer({
                reservations: {
                    maxReservations: 100, // Allow up to 100 clients to reserve slots
                    reservationTtl: 60 * 1000, // Reservation TTL: 60 seconds
                },
            }),
     identify: identify(),
    ping: ping()
        },
  addresses: {
    listen: ['/ip4/0.0.0.0/tcp/0/ws'], // Listen on a random port for WebSockets
  },
    })

    await node.start()
    console.log("Relay listening on:")
    node.getMultiaddrs().forEach(ma => {
        console.log(ma.toString())
    })
}

main()
