import { createLibp2p, Libp2p } from 'libp2p'
import { webSockets } from '@libp2p/websockets'
import { noise } from '@chainsafe/libp2p-noise'
import { mplex } from '@libp2p/mplex'
import { gossipsub } from '@libp2p/gossipsub'
import { bootstrap } from '@libp2p/bootstrap'


export async function createNode(): Promise<Libp2p> {
    const bootstrapAddr = import.meta.env.VITE_BOOTSTRAP_ADDR as string | undefined
    if (!bootstrapAddr) throw new Error('VITE_BOOTSTRAP_ADDR is missing. See .env.example')


    const node = await createLibp2p({
        transports: [webSockets()],
        connectionEncryption: [noise()],
        streamMuxers: [mplex()],
        services: {
            pubsub: gossipsub({ allowPublishToZeroTopicPeers: true })
        },
        peerDiscovery: [
            bootstrap({ list: [bootstrapAddr] })
        ]
    })


    node.addEventListener('peer:discovery', (evt: any) => {
        console.log('[libp2p] Discovered peer', evt.detail.id.toString())
    })
    node.addEventListener('connection:open', (evt: any) => {
        console.log('[libp2p] Connected to', evt.detail.remotePeer.toString())
    })


    await node.start()
    console.log('[libp2p] Started with id', node.peerId.toString())
    return node
}