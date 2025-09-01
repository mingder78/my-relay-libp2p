import { Libp2pSignaling } from './signaling'
{ urls: 'stun:global.stun.twilio.com:3478' }
]
})


this.pc.onicecandidate = (e) => {
    if (e.candidate) this.signaling.publish({ t: 'ice', from: this.myId, ice: e.candidate.toJSON() })
}
this.pc.ontrack = (e) => {
    e.streams[0]?.getTracks().forEach((t) => this.remoteStream.addTrack(t))
}
}


getRemoteStream() { return this.remoteStream }
getLocalStream() { return this.localStream }


async startMic(previewEl ?: HTMLMediaElement) {
    this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    if (previewEl) previewEl.srcObject = this.localStream
}


async initSignalingHandlers(onStatus: (s: string) => void) {
    await this.signaling.subscribe(async (msg) => {
        if (msg.t === 'offer' && !this.inCall) {
            this.side = 'callee'
            onStatus('Received offer; answering…')
            await this.ensureLocalTrack()
            await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp!))
            const answer = await this.pc.createAnswer()
            await this.pc.setLocalDescription(answer)
            await this.signaling.publish({ t: 'answer', from: this.myId, sdp: answer })
            onStatus('Answer sent. Connecting…')
            this.inCall = true
        } else if (msg.t === 'answer' && this.side === 'caller') {
            onStatus('Received answer. Establishing…')
            await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp!))
            this.inCall = true
        } else if (msg.t === 'ice') {
            try { await this.pc.addIceCandidate(msg.ice!) } catch { }
        }
    })
}


async call(onStatus: (s: string) => void) {
    this.side = 'caller'
    onStatus('Creating offer…')
    await this.ensureLocalTrack()
    const offer = await this.pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false })
    await this.pc.setLocalDescription(offer)
    await this.signaling.publish({ t: 'offer', from: this.myId, sdp: offer })
    onStatus('Offer sent. Waiting for answer…')
}


async hangup() {
    this.inCall = false
    this.pc.getSenders().forEach((s) => s.track && s.track.stop())
    this.pc.ontrack = null
    this.pc.onicecandidate = null
    this.pc.close()
}


private async ensureLocalTrack() {
    if (!this.localStream) await this.startMic()
    this.localStream!.getTracks().forEach((t) => this.pc.addTrack(t, this.localStream!))
}
}