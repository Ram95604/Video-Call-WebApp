class PeerService{
    constructor(){
        this.iceCandidateQueue = [];
        if(!this.peer){
            this.peer=new RTCPeerConnection({
                iceServers:[{
                    urls:[
                        "stun:stun.l.google.com:19302",
                        "stun:global.stun.twilio.com:3478",
                    ],
                },
            ],
            });
            this.peer.addEventListener('signalingstatechange', () => {
                if (this.peer.signalingState === 'stable' && this.iceCandidateQueue.length > 0) {
                    this.iceCandidateQueue.forEach(candidate => {
                        this.peer.addIceCandidate(candidate).catch(e => console.error('Error adding queued candidate', e));
                    });
                    this.iceCandidateQueue = [];
                }
            });
        }
    }

    async getAnswer(request){
        if(this.peer){
            await this.peer.setRemoteDescription(request);
            const ans=await this.peer.createAnswer();
            await this.peer.setLocalDescription(new RTCSessionDescription(ans));
            return ans;

        }
    }

    async setLocalDescription(ans){
        if(this.peer){
            // Adjusted to handle have-local-offer state by setting remote description first
            if (this.peer.signalingState === "have-local-offer") {
                await this.peer.setRemoteDescription(new RTCSessionDescription(ans));
            } else if (this.peer.signalingState === "have-remote-offer" || this.peer.signalingState === "stable") {
                await this.peer.setLocalDescription(new RTCSessionDescription(ans));
            } else {
                console.warn("Skipping setLocalDescription due to signalingState:", this.peer.signalingState);
            }
        }
    }
    
    async getOffer(){
        if(this.peer){
            if(this.peer.signalingState === "closed"){
                this.peer = new RTCPeerConnection({
                    iceServers:[{
                        urls:[
                            "stun:stun.l.google.com:19302",
                            "stun:global.stun.twilio.com:3478",
                        ],
                    }],
                });
            }
            const offer=await this.peer.createOffer();
            await this.peer.setLocalDescription(new RTCSessionDescription(offer));
            return offer;
        }
    }

}

const peerServiceInstance = new PeerService();
export default peerServiceInstance;
