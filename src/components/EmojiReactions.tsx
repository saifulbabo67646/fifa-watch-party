import React, { useState, useEffect, forwardRef, useImperativeHandle } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export interface FloatingItem {
  id: string;
  label: string;
  left: number; // Percentage 5% to 95%
  scale: number;
}

export interface EmojiReactionsRef {
  addFloatingReaction: (label: string, leftPositionPercentage?: number) => void;
}

export const EmojiReactions = forwardRef<EmojiReactionsRef, {}>((props, ref) => {
  const [reactions, setReactions] = useState<FloatingItem[]>([]);

  const addFloatingReaction = (label: string, leftPositionPercentage?: number) => {
    const id = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    // If left position is not specified, place in the right third (where reaction buttons are usually located)
    const left = leftPositionPercentage ?? (65 + Math.random() * 25); 
    const scale = 0.8 + Math.random() * 0.5;

    setReactions((prev) => [...prev, { id, label, left, scale }]);
  };

  useImperativeHandle(ref, () => ({
    addFloatingReaction
  }));

  // Automatic clean up of older reactions
  useEffect(() => {
    if (reactions.length === 0) return;
    const interval = setInterval(() => {
      // Remove reactions older than 3 seconds
      const now = Date.now();
      setReactions((prev) => 
        prev.filter((r) => {
          const timestamp = parseInt(r.id.substring(0, 8), 36);
          return now - timestamp < 3000;
        })
      );
    }, 1000);

    return () => clearInterval(interval);
  }, [reactions]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-40" id="particle-overlay">
      <AnimatePresence>
        {reactions.map((r) => (
          <motion.div
            key={r.id}
            initial={{ opacity: 0, y: '100%', scale: 0.5, x: 0 }}
            animate={{ 
              opacity: [0, 1, 1, 0.7, 0], 
              y: '-10%', 
              scale: r.scale,
              x: [0, Math.sin(r.left) * 30, Math.cos(r.left) * -20, Math.sin(r.left) * 15]
            }}
            exit={{ opacity: 0 }}
            transition={{ 
              duration: 2.2, 
              ease: "easeOut",
            }}
            style={{ 
              position: 'absolute', 
              left: `${r.left}%`,
              bottom: '10px',
              fontSize: '28px',
              willChange: 'transform, opacity'
            }}
          >
            {r.label}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
});

EmojiReactions.displayName = 'EmojiReactions';
