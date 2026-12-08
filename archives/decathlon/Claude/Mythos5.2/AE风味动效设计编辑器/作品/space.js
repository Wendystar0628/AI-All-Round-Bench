import * as T from "./lib/three.module.min.js";
import { val } from "./model.js";
const rad = Math.PI / 180;
export function localMatrix(c, l, t) {
  let v = (p) => val(c, l, p, t);
  let m = new T.Matrix4().compose(
    new T.Vector3(v("x"), v("y"), v("z")),
    new T.Quaternion().setFromEuler(
      new T.Euler(v("rx") * rad, v("ry") * rad, v("rz") * rad, "XYZ"),
    ),
    new T.Vector3(v("sx") / 100, v("sy") / 100, v("sz") / 100),
  );
  m.multiply(new T.Matrix4().makeTranslation(-v("ax"), -v("ay"), -v("az")));
  return l.basis ? new T.Matrix4().fromArray(l.basis).multiply(m) : m;
}
export function world(c, l, t, seen = []) {
  if (!l || seen.includes(l.id)) return new T.Matrix4();
  let a = c.layers.find((a) => a.id === l.parent);
  return world(c, a, t, [...seen, l.id]).multiply(localMatrix(c, l, t));
}
