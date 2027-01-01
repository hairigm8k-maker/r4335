export class Air {
  private ctx?:AudioContext
  private level?:GainNode
  private filter?:BiquadFilterNode
  private tone?:OscillatorNode
  private active = false

  start() {
    if(!window.AudioContext) return
    if(!this.ctx) {
      const ctx=this.ctx=new AudioContext()
      const wind=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
      const samples=wind.getChannelData(0)
      for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1
      const noise=ctx.createBufferSource()
      noise.loop=true
      noise.buffer=wind
      this.level=ctx.createGain()
      this.level.gain.value=0
      this.filter=ctx.createBiquadFilter()
      this.filter.type='lowpass'
      noise.connect(this.filter).connect(this.level).connect(ctx.destination)
      this.tone=ctx.createOscillator()
      this.tone.type='triangle'
      const bass=ctx.createGain()
      bass.gain.value=.08
      this.tone.connect(bass).connect(this.level)
      this.tone.start()
      noise.start()
    }
    void this.ctx.resume()
  }
  drive(on:boolean,speed:number) {
    this.active=on
    if(!this.ctx || !this.level || !this.filter || !this.tone)return
    const t=this.ctx.currentTime
    this.level.gain.setTargetAtTime(on?.07+speed*.006:0,t,.11)
    this.filter.frequency.setTargetAtTime(240+speed*19,t,.1)
    this.tone.frequency.setTargetAtTime(38+speed*.69,t,.18)
  }
  ping(from:number,to:number,length:number) {
    if(!this.active||!this.ctx)return
    const ctx=this.ctx, t=ctx.currentTime, osc=ctx.createOscillator(), volume=ctx.createGain()
    osc.frequency.setValueAtTime(from,t)
    osc.frequency.exponentialRampToValueAtTime(to,t+length)
    volume.gain.setValueAtTime(.07,t)
    volume.gain.exponentialRampToValueAtTime(.0001,t+length)
    osc.connect(volume).connect(ctx.destination)
    osc.start()
    osc.stop(t+length)
  }
}
