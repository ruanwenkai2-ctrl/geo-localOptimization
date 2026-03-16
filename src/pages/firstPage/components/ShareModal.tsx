import React from 'react'
import { motion } from 'framer-motion'

interface ShareModalProps {
  onClose: () => void
}

export default function ShareModal({ onClose }: ShareModalProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.8, y: 50 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.8, y: 50 }}
        className="bg-gray-800 p-6 rounded-lg max-w-sm text-center"
        onClick={e => e.stopPropagation()}
      >
        <h2 className="text-2xl mb-4">分享这个直播</h2>
        <p className="mb-4">打开您的浏览器,与朋友分享这个精彩的内容!</p>
        <button
          className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
          onClick={onClose}
        >
          关闭
        </button>
      </motion.div>
    </motion.div>
  )
}

