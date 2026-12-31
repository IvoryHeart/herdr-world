import { ExtrudeGeometry, Shape } from "three";

/**
 * A flag on its pole: a swallowtail `w` long and `h` high, flying towards +x
 * from its pole at the origin, its middle at half its height. The notch at
 * its end keeps it a flag from afar, where a small plain plate on a pole
 * reads as a letter F.
 */
export function islesFlagGeometry(w: number, h: number, thick: number) {
  const cloth = new Shape();
  cloth.moveTo(0, -h / 2);
  cloth.lineTo(w, -h / 2);
  cloth.lineTo(w * 0.68, 0);
  cloth.lineTo(w, h / 2);
  cloth.lineTo(0, h / 2);
  cloth.closePath();
  const flag = new ExtrudeGeometry(cloth, {
    depth: thick,
    bevelEnabled: false,
  });
  flag.translate(0, 0, -thick / 2);
  return flag;
}
