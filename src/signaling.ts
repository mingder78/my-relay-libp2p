import type { Libp2p } from 'libp2p'


type SignalMsg = {
    t: 'offer' | 'answer' | 'ice'
    from: string
    sdp?: RTCSessionDescriptionInit
    ice?: RTCIceCandidateInit
}


export class Libp2pSignaling {
    private topic: string
    constructor(private node: Libp2p, roomId: string) {
        this.topic = `webrtc-room:${roomId}`
    }


    async subscribe(onMessage: (m: SignalMsg) => void) {
        await this.node.services.pubsub.subscribe(this.topic)
        this.node.services.pubsub.addEventListener('message', (evt: any) => {
            const { detail } = evt
            if (detail.topic !== this.topic) return
            try {
                const msg = JSON.parse(new TextDecoder().decode(detail.data)) as SignalMsg
                if (msg.from === this.node.peerId.toString()) return // ignore self
                onMessage(msg)
            } catch (e) {
                console.warn('Bad signal msg', e)
            }
        })
    }


    publish(msg: SignalMsg) {
        const data = new TextEncoder().encode(JSON.stringify(msg))
        return this.node.services.pubsub.publish(this.topic, data)
    }
}