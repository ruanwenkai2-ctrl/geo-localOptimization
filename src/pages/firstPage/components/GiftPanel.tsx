import React, { useState } from 'react'
import { X } from 'lucide-react'

interface Gift {
  id: number
  name: string
  price: number
  emoji: string
}

const GIFTS: Gift[] = [
  { id: 1, name: "爱心", price: 1, emoji: "❤️" },
  { id: 2, name: "蛋糕", price: 5, emoji: "🎂" },
  { id: 3, name: "花束", price: 10, emoji: "💐" },
  { id: 4, name: "钻石", price: 50, emoji: "💎" },
  { id: 5, name: "皇冠", price: 100, emoji: "👑" },
  { id: 6, name: "火箭", price: 500, emoji: "🚀" },
  { id: 7, name: "星星", price: 2, emoji: "⭐" },
  { id: 8, name: "气球", price: 3, emoji: "🎈" },
  { id: 9, name: "礼物", price: 20, emoji: "🎁" },
  { id: 10, name: "彩虹", price: 30, emoji: "🌈" },
  { id: 11, name: "魔法棒", price: 40, emoji: "🪄" },
  { id: 12, name: "烟花", price: 60, emoji: "🎆" },
  { id: 13, name: "奖杯", price: 80, emoji: "🏆" },
  { id: 14, name: "宝石", price: 90, emoji: "💎" },
  { id: 15, name: "皇冠", price: 120, emoji: "👑" },
]

interface GiftPanelProps {
  onClose: () => void
  onGiftSelect: (gift: Gift) => void
  show: boolean
}

export default function GiftPanel({ onClose, onGiftSelect, show }: GiftPanelProps) {
  const [selectedGift, setSelectedGift] = useState<Gift | null>(null)

  const handleGiftClick = (gift: Gift) => {
    setSelectedGift(gift)
  }

  const handleConfirm = () => {
    if (selectedGift) {
      onGiftSelect(selectedGift)
      onClose()
    }
  }

  return (
    <div className={show?'gift-panel show':'gift-panel'}>
      <div className="gift-panel-header">
        <h2>选择礼物</h2>
        <button onClick={onClose} className="close-button">
          <X size={24} />
        </button>
      </div>
      <div className="gift-grid">
        {GIFTS.map((gift) => (
          <button
            key={gift.id}
            className={`gift-item ${selectedGift?.id === gift.id ? 'selected' : ''}`}
            onClick={() => handleGiftClick(gift)}
          >
            <span className="gift-emoji">{gift.emoji}</span>
            <span className="gift-name">{gift.name}</span>
            <span className="gift-price">{gift.price} 币</span>
          </button>
        ))}
      </div>
      <div className="gift-panel-footer">
        <button
          className="confirm-button"
          onClick={handleConfirm}
          disabled={!selectedGift}
        >
          确认赠送
        </button>
      </div>
    </div>
  )
}

