import React, { useState, useCallback } from 'react'
import { Heart, Gift, Share2 } from 'lucide-react'
import { ChatPanel, GiftPanel, ShareModal, VideoPlayer } from './components'
import './styles/main.less'

const GIFT_EMOJIS = ['🎁', '🎈', '🎉', '🍰', '💐', '🏆', '💎', '🥇']

function App() {
  const [showShareModal, setShowShareModal] = useState(false)
  const [showGiftPanel, setShowGiftPanel] = useState(false)
  const [likeCount, setLikeCount] = useState(0)
  const [floatingItems, setFloatingItems] = useState<{ id: number; content: string; style: React.CSSProperties }[]>([])

  const addFloatingItem = useCallback((content: string) => {
    const id = Date.now()
    const style = {
      left: `${Math.random() * 80 + 10}%`,
      animationDuration: `${1.5 + Math.random() * 0.5}s`,
    }
    setFloatingItems(prev => [...prev, { id, content, style }])
    setTimeout(() => {
      setFloatingItems(prev => prev.filter(item => item.id !== id))
    }, 2000)
  }, [])

  const handleLikeClick = () => {
    setLikeCount(likeCount + 1)
    addFloatingItem('❤️')
  }

  const handleGiftClick = () => {
    setShowGiftPanel(true)
  }

  const handleGiftSelect = (gift: { emoji: string }) => {
    addFloatingItem(GIFT_EMOJIS[Math.floor(Math.random() * GIFT_EMOJIS.length)])
    addFloatingItem(gift.emoji)
  }

  const handleShareClick = () => {
    setShowShareModal(true)
  }

  return (
    <div className="app-container">
      <VideoPlayer />
      <button 
        className="share-button" 
        onClick={handleShareClick}
        aria-label="Share"
      >
        <Share2 size={24} />
      </button>
      <div className="interaction-panel">
        <div className="avatar-frame">
          <img src="https://img3.airdoc.com/staticResources/website/static/js/slitLamp1.jpg" alt="User Avatar" />
        </div>
        <button 
          className="interaction-button like-button" 
          onClick={handleLikeClick}
          aria-label={`Like, current count: ${likeCount}`}
        >
          <Heart size={24} />
          <span>{likeCount}</span>
        </button>
        <button 
          className="interaction-button gift-button" 
          onClick={handleGiftClick}
          aria-label="Send gift"
        >
          <Gift size={24} />
        </button>
        {floatingItems.map(item => (
          <span key={item.id} className="floating-item" style={item.style}>
            {item.content}
          </span>
        ))}
      </div>
      <div className="chat-panel-container">
        <ChatPanel />
      </div>
      {showShareModal && <ShareModal onClose={() => setShowShareModal(false)} />}
	  <GiftPanel
          show={showGiftPanel}
          onClose={() => setShowGiftPanel(false)}
          onGiftSelect={handleGiftSelect}
        />
    </div>
  )
}

export default App
