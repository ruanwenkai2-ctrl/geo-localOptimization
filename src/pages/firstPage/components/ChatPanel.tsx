import React, { useState, useEffect, useRef } from 'react'
import EmojiPicker, { EmojiClickData } from 'emoji-picker-react'
import { Tabs } from 'antd'
import type { TabsProps } from 'antd'
const { TabPane } = Tabs

interface Message {
  id: number
  text: string
  avatar: string
  timestamp: number
  username: string
}

export default function ChatPanel() {
  const [messages, setMessages] = useState<Message[]>([])
  const [inputMessage, setInputMessage] = useState('')
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [isExpanded, setIsExpanded] = useState(true)
  const [showRanking, setShowRanking] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const interval = setInterval(() => {
      setMessages(prevMessages => [
        ...prevMessages,
        {
          id: Date.now(),
          text: `新消息 ${Date.now()}`,
          avatar: `https://via.placeholder.com/50?text=${Date.now() % 10}`,
          timestamp: Date.now(),
          username: `用户${Date.now() % 10}`
        }
      ].slice(-50))
    }, 3000)

    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (inputMessage.trim()) {
      setMessages(prevMessages => [
        ...prevMessages,
        {
          id: Date.now(),
          text: inputMessage.trim(),
          avatar: 'https://via.placeholder.com/50?text=Me',
          timestamp: Date.now(),
          username: '我'
        }
      ])
      setInputMessage('')
      setShowEmojiPicker(false)
    }
  }

  const handleEmojiClick = (emoji: EmojiClickData) => {
    setInputMessage(prev => prev + emoji.emoji)
    inputRef.current?.focus()
  }

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp)
    return `${date.getHours()}:${date.getMinutes().toString().padStart(2, '0')}`
  }

  return (
    <div className="chat-container">
      <div className={`chat-panel ${isExpanded ? '' : 'expanded'}`} style={{
        height: isExpanded ? '340px' : '80px',
        transition: 'transform 0.3s ease'
      }}>
        <div className="resize-controls">
          <button 
            className="resize-button"
            onClick={() => setIsExpanded(!isExpanded)}
            title={isExpanded ? '缩小' : '放大'}
          />
        </div>

        <div className="chat-messages">
          {messages.map(message => (
            <div key={message.id} className="chat-message">
              <img src={message.avatar} alt="User Avatar" className="avatar" />
              <div className="content">
                <div className="username">{message.username}</div>
                <div className="text">{message.text}</div>
                <div className="timestamp">{formatTime(message.timestamp)}</div>
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSubmit} className="chat-input-container">
          <div className="emoji-picker-container">
            <button
              type="button"
              className="emoji-button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            >
              😊
            </button>
            <div className={`emoji-picker ${showEmojiPicker ? 'visible' : ''}`}>
              <EmojiPicker 
                onEmojiClick={handleEmojiClick}
                previewConfig={{ showPreview: false }}
                searchDisabled
                skinTonesDisabled
                width={300}
                height={350}
              />
            </div>
          </div>
          <input
            ref={inputRef}
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder="输入消息..."
            className="chat-input"
          />
          <button 
            type="submit" 
            className="send-button"
            style={{ 
              width: inputMessage.length > 0 ? '80px' : '40px',
              borderRadius: '20px',
              transition: 'all 0.3s ease',
              backgroundColor: inputMessage.length > 0 ? '#1890ff' : '#ccc',
              color: inputMessage.length > 0 ? '#fff' : '#666'
            }}
          >
            {inputMessage.length > 0 ? '发送' : '✉️'}
          </button>
        </form>
      </div>

      {/* 排行榜按钮 */}
      <button 
        className="ranking-icon-button"
        onClick={() => setShowRanking(!showRanking)}
        title="排行榜"
      >
        🏆
      </button>

      {/* 排行榜面板 */}
      <div className={`ranking-panel ${showRanking ? 'visible' : ''}`}>
        <div className="ranking-header">
          <h3>排行榜</h3>
          <button 
            className="close-button"
            onClick={() => setShowRanking(false)}
          >
            ×
          </button>
        </div>
        <Tabs defaultActiveKey="1" centered>
          <TabPane tab="分享TOP10" key="1">
            <div className="ranking-list">
              {Array.from({length: 10}).map((_, i) => (
                <div key={i} className="ranking-item">
                  <span className="rank">{i + 1}</span>
                  <span className="name">用户{i + 1}</span>
                  <span className="value">{Math.floor(Math.random() * 1000)}次</span>
                </div>
              ))}
            </div>
          </TabPane>
          <TabPane tab="点赞TOP10" key="2">
            <div className="ranking-list">
              {Array.from({length: 10}).map((_, i) => (
                <div key={i} className="ranking-item">
                  <span className="rank">{i + 1}</span>
                  <span className="name">用户{i + 1}</span>
                  <span className="value">{Math.floor(Math.random() * 1000)}个</span>
                </div>
              ))}
            </div>
          </TabPane>
          <TabPane tab="礼物TOP10" key="3">
            <div className="ranking-list">
              {Array.from({length: 10}).map((_, i) => (
                <div key={i} className="ranking-item">
                  <span className="rank">{i + 1}</span>
                  <span className="name">用户{i + 1}</span>
                  <span className="value">¥{Math.floor(Math.random() * 10000)}</span>
                </div>
              ))}
            </div>
          </TabPane>
        </Tabs>
      </div>
    </div>
  )
}
