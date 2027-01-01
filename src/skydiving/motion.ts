import { Matrix4, Vector3, type PerspectiveCamera } from 'three'

// Transform the current clip coordinates into the previous camera's clip space.
// One matrix replaces a velocity texture and no previous colour buffer is retained.
export class CameraMotion {
  readonly transform = new Matrix4()
  private previous = new Matrix4()
  private position = new Vector3()
  private valid = false
  private first = false

  reset() { this.valid = false }

  sample(camera: PerspectiveCamera, dt: number, first: boolean, enabled: boolean) {
    const continuous = this.valid && enabled && first===this.first && dt>0 && dt<=.1
      && camera.position.distanceToSquared(this.position)<144
    if (continuous) {
      this.transform.multiplyMatrices(this.previous,camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    }
    this.previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    this.position.copy(camera.position)
    this.first = first
    this.valid = enabled && dt>0
    // Fixed exposure time, with at most one frame of movement at low FPS.
    return continuous ? Math.min(1,.022/dt) : 0
  }
}
