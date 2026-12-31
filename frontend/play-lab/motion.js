import {moves} from './config.js'
import {kneeAngle} from '../../static/cloud/capture-core.mjs'

const strategies={
  squats:{read(p,width,height){
    const angle=kneeAngle(p,width,height)
    return angle==null?null:angle>155?'rest':angle<115?'move':'between'
  }},
  arms:{visible:[0,11,12,15,16],read(p){
    if(p[15].y<p[0].y-.04 && p[16].y<p[0].y-.04) return 'move'
    if(p[15].y>p[11].y && p[16].y>p[12].y) return 'rest'
    return 'between'
  }},
  march:{visible:[11,12,23,24,25,26],alternate:true,read(p){
    const gap=(p[25].y-p[26].y)/Math.max(.12,p[23].y-p[11].y)
    if(Math.abs(gap)<.13) return 'rest'
    if(Math.abs(gap)>.32) return gap>0?'right':'left'
    return 'between'
  }},
}

function strategyFor(key){
  const move=moves[key]
  if(!Object.hasOwn(moves,key) || !Object.hasOwn(strategies,move.detector) ||
     !Number.isSafeInteger(move.rate) || move.rate<=0) throw Error('Invalid exercise configuration: '+key)
  return strategies[move.detector]
}
Object.keys(moves).forEach(strategyFor)

export function detector(key) {
  const strategy=strategyFor(key)
  let phase='', candidate='', since=0, lastSide='', lastRep=-Infinity, lastFrame=0
  return (points,width,height,t)=>{
    const pose=!points || strategy.visible?.some(i=>!(points[i]?.visibility>.6))?null:strategy.read(points,width,height)
    if (!pose || t-lastFrame>600) {phase='';candidate=''}
    lastFrame=t
    if(!pose) return 'Move into view'
    if(pose!==candidate) {candidate=pose;since=t}
    if(t-since>=100 && pose!=='between') {
      if(pose==='rest'){
        const completed=phase && phase!=='rest' && t-lastRep>500
        if(completed) {lastSide=phase;lastRep=t}
        phase='rest'
        if(completed) return '+1'
      } else if(phase==='rest' && (!strategy.alternate||lastSide!==pose)) phase=pose
    }
    return !phase?'Start at rest':phase==='rest'?'Ready':'Return to start'
  }
}

export function startTracking(key,report,onRep) {
  let closed=false, stream, model, frame
  const video=document.createElement('video')
  video.muted=true
  video.playsInline=true
  const detect=detector(key)
  function stop(){
    closed=true
    cancelAnimationFrame(frame)
    stream?.getTracks().forEach(t=>t.stop())
    video.srcObject=null
    model?.close()
    model=null
  }
  function fail(){
    if(!closed) report('Camera unavailable. Use simulation or retry.')
    stop()
  }
  async function open(){
    stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false})
    if(closed) return stop()
    video.srcObject=stream
    stream.getVideoTracks()[0].onended=fail
    await video.play()
    const {FilesetResolver,PoseLandmarker}=await import('/vision/vision_bundle.mjs')
    const files=await FilesetResolver.forVisionTasks('/vision')
    if(closed) return
    model=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'/vision/pose_landmarker_lite.task',delegate:'CPU'},runningMode:'VIDEO',numPoses:1})
    if(closed) return stop()
    let previous=-1
    function loop(t){
      if(closed) return
      try {
        if(video.readyState>=2 && previous!==video.currentTime){
          previous=video.currentTime
          const p=model.detectForVideo(video,t).landmarks[0]
          const message=detect(p,video.videoWidth,video.videoHeight,t)
          if(message==='+1') onRep()
          report(message)
        }
        frame=requestAnimationFrame(loop)
      } catch {fail()}
    }
    frame=requestAnimationFrame(loop)
  }
  open().catch(fail)
  return stop
}
