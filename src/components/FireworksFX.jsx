import React, { useEffect, useRef } from 'react'

export default function FireworksFX({ isNewYear }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (!isNewYear) return

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')

    let animationFrameId
    let width = (canvas.width = window.innerWidth)
    let height = (canvas.height = window.innerHeight)

    const handleResize = () => {
      width = canvas.width = window.innerWidth
      height = canvas.height = window.innerHeight
    }

    window.addEventListener('resize', handleResize)

    const particles = []
    const rockets = []
    const colors = ['#38bdf8', '#fbbf24', '#c084fc', '#34d399', '#f43f5e', '#a855f7', '#38bdf8']

    function createRocket() {
      rockets.push({
        x: Math.random() * width,
        y: height,
        vx: (Math.random() - 0.5) * 4,
        vy: -(Math.random() * 6 + 10),
        targetY: Math.random() * (height * 0.4) + (height * 0.1),
        color: colors[Math.floor(Math.random() * colors.length)]
      })
    }

    function createExplosion(x, y, color) {
      const particleCount = 45
      for (let i = 0; i < particleCount; i++) {
        const angle = (Math.PI * 2 / particleCount) * i + Math.random() * 0.2
        const speed = Math.random() * 6 + 2
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          alpha: 1,
          decay: Math.random() * 0.015 + 0.01,
          gravity: 0.1
        })
      }
    }

    let rocketTimer = 0

    function loop() {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0, 0, 0, 0.2)'
      ctx.fillRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'lighter'

      rocketTimer++
      if (rocketTimer % 20 === 0) {
        createRocket()
      }

      // Update rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]
        r.x += r.vx
        r.y += r.vy

        ctx.beginPath()
        ctx.arc(r.x, r.y, 3, 0, Math.PI * 2)
        ctx.fillStyle = r.color
        ctx.fill()

        if (r.y <= r.targetY || r.vy >= 0) {
          createExplosion(r.x, r.y, r.color)
          rockets.splice(i, 1)
        }
      }

      // Update particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.x += p.vx
        p.y += p.vy
        p.vy += p.gravity
        p.alpha -= p.decay

        if (p.alpha <= 0) {
          particles.splice(i, 1)
          continue
        }

        ctx.beginPath()
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2)
        ctx.fillStyle = p.color
        ctx.globalAlpha = p.alpha
        ctx.fill()
      }

      ctx.globalAlpha = 1
      animationFrameId = requestAnimationFrame(loop)
    }

    // Initial burst
    for (let i = 0; i < 5; i++) createRocket()

    loop()

    return () => {
      cancelAnimationFrame(animationFrameId)
      window.removeEventListener('resize', handleResize)
    }
  }, [isNewYear])

  if (!isNewYear) return null

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 9998
      }}
    />
  )
}
