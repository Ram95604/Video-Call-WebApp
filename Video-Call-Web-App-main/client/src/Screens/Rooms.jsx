import React, {useEffect,useCallback,useState} from "react";
import { useSocket } from "../context/SocketProvider";
import peer from "../peer"
import { useNavigate } from "react-router-dom";

const RoomPage=()=>{
    const socket=useSocket();
    const [remoteSocketId,setRemoteSocketId]=useState(null)
    const [myVideo,setmyVideo]=useState();
    const [remoteStream,setRemoteStream]=useState();
    const [isCallActive, setIsCallActive] = useState(false);

    
    const UserJoined=useCallback(({email,id})=>{
        console.log(`Email ${email} joined room`);
        setRemoteSocketId(id);
    },[]);
    const navigate = useNavigate();

    
    const CallUser = useCallback(async () => {
        if (isCallActive) {
          setIsCallActive(false);
          navigate("/");
        } else {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          const offer = await peer.getOffer();
          socket.emit("user:call", { to: remoteSocketId, offer });

          setIsCallActive(true);
          setmyVideo(stream);
        }
      }, [isCallActive, remoteSocketId, socket, navigate]);
      
    
    const sendStreams=useCallback(()=>{
        if (!myVideo) return;
        for(const track of myVideo.getTracks()){
            const existingSender = peer.peer.getSenders().find(sender => sender.track === track);
            if (!existingSender) {
                peer.peer.addTrack(track,myVideo);
            }
        }
    },[myVideo]);

    const IncomingCall = useCallback(async({from,offer})=>{
        setRemoteSocketId(from);
        const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});
        setmyVideo(stream);
        console.log(`Incoming Call`,from,offer);
        const ans=await peer.getAnswer(offer);
        socket.emit("call:accepted",{to:from,ans});
        sendStreams();

    },[socket, sendStreams]);

    const CallAccepted=useCallback(({from,ans})=>{
        peer.setLocalDescription(ans);
        console.log("call:accepted!");
        sendStreams();
        
    },[sendStreams]);


    const NegoNeeded=useCallback(async ()=>{
        const offer=await peer.getOffer();
        socket.emit("peer:nego:needed",{offer,to:remoteSocketId});

    },[remoteSocketId,socket]);

    useEffect(()=>{
        peer.peer.addEventListener("negotiationneeded",NegoNeeded);
        return()=>{
            peer.peer.removeEventListener("negotiationneeded",NegoNeeded);
        };
    },[NegoNeeded]);

    const NegoNeedIncoming=useCallback(async({from,offer})=>{
        const ans=await peer.getAnswer(offer);
        socket.emit("peer:nego:done",{to:from,ans});
    },[socket]);

    const NegoNeedFinal=useCallback(async({ans})=>{
        await peer.setLocalDescription(ans)
    },[]);

    useEffect(()=>{
        peer.peer.addEventListener("track",async(ev)=>{
            const remoteStream=ev.streams;
            console.log("GOT TRACKS");
            setRemoteStream(remoteStream[0]);
        });
    },[]);

    const getResolutionLabel = (width, height) => {
        const resolutions = [
            { label: '240p', width: 320, height: 240 },
            { label: '360p', width: 480, height: 360 },
            { label: '480p', width: 640, height: 480 },
            { label: '720p', width: 1280, height: 720 },
            { label: '1080p', width: 1920, height: 1080 },
        ];
        const match = resolutions.find(res => res.width === width && res.height === height);
        return match ? match.label : `${width}x${height}`;
    };

    const logStats = useCallback(async () => {
        try {
            const stats = await peer.peer.getStats();
            stats.forEach(report => {
                if (report.type === 'inbound-rtp' && report.mediaType === 'video') {
                    const resolution = getResolutionLabel(report.frameWidth, report.frameHeight);
                    const bitrate = report.bytesReceived ? (report.bytesReceived * 8 / 5 / 1000).toFixed(2) : 0; // kbps over 5 seconds
                    console.log('Video Quality Stats:', {
                        packetsLost: report.packetsLost,
                        packetsReceived: report.packetsReceived,
                        bytesReceived: report.bytesReceived,
                        framesReceived: report.framesReceived,
                        resolution: resolution,
                        bitrate: `${bitrate} kbps`
                    });
                }
                if (report.type === 'candidate-pair' && report.state === 'succeeded') {
                    console.log('Latency (RTT):', report.currentRoundTripTime * 1000, 'ms');
                }
            });
        } catch (error) {
            console.error('Error getting stats:', error);
        }
    }, []);

    useEffect(() => {
        const handleIceCandidate = (event) => {
            if (event.candidate && remoteSocketId) {
                socket.emit('ice:candidate', { to: remoteSocketId, candidate: event.candidate });
            }
        };
        peer.peer.addEventListener('icecandidate', handleIceCandidate);
        return () => {
            peer.peer.removeEventListener('icecandidate', handleIceCandidate);
        };
    }, [socket, remoteSocketId]);

    useEffect(() => {
        if (remoteStream) {
            const interval = setInterval(logStats, 5000); // Log stats every 5 seconds
            return () => clearInterval(interval);
        }
    }, [remoteStream, logStats]);

    useEffect(()=>{
        socket.on("user:joined",UserJoined);
        socket.on("incoming:call",IncomingCall);
        socket.on("call:accepted",CallAccepted);
        socket.on("peer:nego:needed",NegoNeedIncoming);
        socket.on("peer:nego:final",NegoNeedFinal);
        socket.on("ice:candidate", async ({candidate}) => {
            try {
                if (peer.peer.remoteDescription) {
                    await peer.peer.addIceCandidate(new RTCIceCandidate(candidate));
                } else {
                    console.warn("Remote description not set yet. Delaying addIceCandidate.");
                    // Optionally queue candidates here for later addition
                }
            } catch (error) {
                console.error("Error adding received ice candidate", error);
            }
        });

        return ()=>{
          socket.off("user:joined",UserJoined);
            socket.off("incoming:call",IncomingCall);
            socket.off("call:accepted",CallAccepted);
            socket.off("peer:nego:needed",NegoNeedIncoming);
            socket.off("peer:nego:final",NegoNeedFinal);
            socket.off("ice:candidate");

        }
    },[socket,UserJoined,IncomingCall,CallAccepted,NegoNeedIncoming,NegoNeedFinal]);



    return(
        <div className="roomfull">
            <h1 style={{fontSize:"100px",color:"white",fontWeight:"700",WebkitTextStroke:"1.2px red"}}>Room <span style={{color:"#ededed"}}>Page</span></h1>
            <h4 style={{fontSize:"60px",color:"#ededed",marginTop:"40px",WebkitTextStroke:"1.2px red"}}>{remoteSocketId ? "Connected Successfully!!" : "wating for other person to join"}</h4>
            {remoteSocketId === null && (
      <div className="buffering-spinner"></div>
    )}
            {myVideo && <button onClick={sendStreams} style={{marginTop:"15px",width:"180px",height:"40px",fontSize:"25px",cursor:"pointer",fontWeight:"bold",borderRadius:"15px"}}>Share Video</button>}
            {
                remoteSocketId && <button onClick={CallUser} style={{width:"150px",height:"40px",marginLeft:"15px",fontSize:"25px",cursor:"pointer",fontWeight:"bold",borderRadius:"15px"}}>{isCallActive ? "Disconnect" : "CALL"}</button>
            }
            <div className="talking">
                {
                    myVideo && (
                        <>
                            <div className="texts">

                                <h1>My Video</h1>
                            </div>
                            <div>

                            <video
                                key={myVideo.id}
                                autoPlay
                                muted
                                style={{ height: "600px", width: "600px" }}
                                ref={(video) => { if (video) video.srcObject = myVideo; }}
                            />
                            </div>
                        </>
                    )
                }
                {
                    remoteStream && (
                        <>
                            <div className="texts">

                            <h1>Friend's Video</h1>
                            </div>
                            <div>

                            <video
                                key={remoteStream.id}
                                autoPlay
                                muted
                                style={{ height: "600px", width: "600px" }}
                                ref={(video) => { if (video) video.srcObject = remoteStream; }}
                            />
                            </div>
                        </>
                    )
                }
            </div>
        </div>
    );
};

export default RoomPage;