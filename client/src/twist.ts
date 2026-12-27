import * as THREE from 'three';
import type { Track } from '../../shared/track.ts';

const m = new THREE.Matrix4();

/** Đưa một vật đặt trên đường phẳng ở s tới đúng chỗ trên tường hay dưới bụng đảo. */
export function bend(T: Track, s: number, at: THREE.Matrix4): THREE.Matrix4 {
  const t = T.twist(s);
  return t ? at.premultiply(m.fromArray(t)) : at;
}
/** Điểm trên mặt đường, cao hơn mặt đường y mét. */
export function lay(T: Track, s: number, d: number, y: number): [number, number, number] {
  const p = T.pointAt(s, d);
  const t = T.twist(s);
  const h = p.y + y;
  if (!t) return [p.x, h, p.z];
  return [0, 1, 2].map((i) => t[i]! * p.x + t[4 + i]! * h + t[8 + i]! * p.z + t[12 + i]!) as [number, number, number];
}
/** Khung chứa đi theo mặt đường: vật bên trong cứ đặt như trên đường phẳng. */
export class Hold extends THREE.Group {
  override matrixAutoUpdate = false;
  /** t null là đường nằm ngang. */
  follow(t: number[] | null): void {
    if (t) this.matrix.fromArray(t);
    else this.matrix.identity();
    this.matrixWorld.copy(this.matrix);
    this.matrixWorldNeedsUpdate = true;
  }
}
