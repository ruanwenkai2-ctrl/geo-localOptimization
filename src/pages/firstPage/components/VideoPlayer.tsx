import React, { useState } from 'react'
import ReactPlayer from 'react-player'
import { Canvas } from '@react-three/fiber'
import { Stars } from '@react-three/drei'
import { Pause } from 'lucide-react'

const VideoPlayer = () => {
  const [isPlaying, setIsPlaying] = useState(true)

  const handleVideoClick = () => {
    setIsPlaying(!isPlaying)
  }

  return (
    <>
      <div className="video-container">
        <Canvas>
          <Stars />
        </Canvas>
      </div>
      <div 
        className="video-container" 
        onClick={handleVideoClick}
        role="button"
        aria-label="Video player"
        tabIndex={0}
      >
        <ReactPlayer
          url="https://img3.airdoc.com/staticResources/website/static/js/slitLampvideo2.mp4"
          playing={isPlaying}
          width="100%"
          height="100%"
        />
        {!isPlaying && (
          <div className="pause-overlay">
            <Pause size={64} />
          </div>
        )}
      </div>
    </>
  )
}

export default VideoPlayer
