import { createLibp2p, type Libp2p } from 'libp2p'
import { webRTC, webRTCDirect } from '@libp2p/webrtc'
import { webSockets } from '@libp2p/websockets'
import { webTransport } from '@libp2p/webtransport'
import { noise } from '@chainsafe/libp2p-noise'
import { yamux } from '@chainsafe/libp2p-yamux'
import { multiaddr } from '@multiformats/multiaddr'

const log = (...args: any[]) => {
    const el = document.getElementById('log')!
    el.innerHTML += args.map(String).join(' ') + '<br/>'
    console.log(...args)
}

let pc: RTCPeerConnection
let node: Libp2p
let signalSend: (msg: any) => void

async function openSignal(libp2pNode: Libp2p, target: string) {
    const conn = await libp2pNode.dial(multiaddr(target))
    const stream = await conn.newStream(['/signal/1.0.0'])

    const encoder = new TextEncoder()
    const decoder = new TextDecoder()

    const send = async (msg: any) => {
        const data = encoder.encode(JSON.stringify(msg) + '\n')
        await stream.sink([data])
    }

        ; (async () => {
            for await (const chunk of stream.source) {
                const str = decoder.decode(chunk.subarray())
                str.trim().split('\n').forEach(line => {
                    if (!line) return
                    const msg = JSON.parse(line)
                    onSignal(msg)
                })
            }
        })()

    return { send }
}

async function setup() {
    const role = (document.getElementById('role') as HTMLSelectElement).value
    const target = (document.getElementById('target') as HTMLInputElement).value

    node = await createLibp2p({
        transports: [
            webRTC(),
            webRTCDirect(),
            webSockets(),
            webTransport()
        ],
        connectionEncrypters: [noise()],
        streamMuxers: [yamux()]
    })

    log('libp2p started with id:', node.peerId.toString())

    pc = new RTCPeerConnection()

    pc.onicecandidate = ev => {
        if (ev.candidate && signalSend) {
            signalSend({ candidate: ev.candidate })
        }
    }

    pc.ontrack = ev => {
        const audioEl = document.getElementById('remote') as HTMLAudioElement
        audioEl.srcObject = ev.streams[0]
        audioEl.play().catch(console.error)
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach(track => pc.addTrack(track, stream))

    if (role === 'caller') {
        const { send } = await openSignal(node, target)
        signalSend = send
        const offer = await pc.createOffer({ offerToReceiveAudio: true })
        await pc.setLocalDescription(offer)
        await signalSend({ sdp: offer })
    } else {
        node.handle('/signal/1.0.0', async ({ stream }) => {
            const decoder = new TextDecoder()
            for await (const chunk of stream.source) {
                const str = decoder.decode(chunk.subarray())
                str.trim().split('\n').forEach(async line => {
                    if (!line) return
                    const msg = JSON.parse(line)
                    await onSignal(msg, stream)
                })
            }
        })
    }
}

async function onSignal(msg: any, stream?: any) {
    if (msg.sdp) {
        const desc = new RTCSessionDescription(msg.sdp)
        await pc.setRemoteDescription(desc)
        if (desc.type === 'offer') {
            const answer = await pc.createAnswer()
            await pc.setLocalDescription(answer)
            if (stream) {
                const encoder = new TextEncoder()
                const data = encoder.encode(JSON.stringify({ sdp: answer }) + '\n')
                await stream.sink([data])
            } else if (signalSend) {
                await signalSend({ sdp: answer })
            }
        }
    } else if (msg.candidate) {
        try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate))
        } catch (err) {
            console.error('Error adding ICE candidate:', err)
        }
    }
}

; (document.getElementById('connect') as HTMLButtonElement).onclick = () => {
    setup().catch(err => log('fatal: ' + err))
}

Object.assign(window, { log })
