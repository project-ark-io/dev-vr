import { Color, Group, InstancedMesh, Object3D, Vector3, type BufferGeometry } from 'three';
import { garden, lights } from '../panels/theme.ts';
import { circle, Paint, paintMaterial, randomFrom } from './paint.ts';

interface Bed {
  x: number;
  z: number;
}

const bedSize = { wide: 1.6, long: 2.4, high: 0.12 };
/** Beds for one quarter. Turned four times, they surround the viewer without overlapping. */
const quarter: Bed[] = [
  [1.9, 4],
  [1.9, 7],
  [4, 7],
  [1.9, 10],
  [4, 10],
  [6.1, 10],
].flatMap(([x = 0, z = 0]) => [
  { x, z: -z },
  { x: -x, z: -z },
]);

const kinds = ['daisy', 'tulip', 'spike', 'leafy'] as const;
type Kind = (typeof kinds)[number];

/** Neat rows, one kind to a bed. Each kind is drawn in one go, however many there are. */
export function flowerBeds(): Group {
  const group = new Group();
  const random = randomFrom(77);
  const soil = new Paint();
  const plants: Record<Kind, { place: Object3D; color: Color }[]> = {
    daisy: [],
    tulip: [],
    spike: [],
    leafy: [],
  };
  for (let way = 0; way < 4; way++) {
    const turn = (way * Math.PI) / 2;
    const place = (x: number, y: number, z: number) =>
      new Vector3(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), turn);
    quarter.forEach(({ x, z }, index) => {
      drawBed(soil, (across, up, along) => place(x + across, up, z + along));
      const kind = kinds[(index + way) % kinds.length] ?? 'daisy';
      const color = lights.flowers[(index * 3 + way * 2) % lights.flowers.length] ?? '';
      // The far beds are behind the labels, so evening has already reached them.
      const dusk = kind === 'leafy' ? 1 : z > -5 ? 0.9 : z > -8 ? 0.4 : 0.3;
      for (let across = -0.6; across <= 0.61; across += 0.3) {
        for (let along = -1; along <= 1.01; along += 0.33) {
          const plant = new Object3D();
          const loose = () => (random() - 0.5) * 0.09;
          plant.position.copy(place(x + across + loose(), bedSize.high, z + along + loose()));
          plant.rotation.y = random() * Math.PI * 2;
          plant.scale.setScalar(0.8 + random() * 0.4);
          plant.updateMatrix();
          const own = new Color(kind === 'leafy' ? garden.sprout : color);
          plants[kind].push({
            place: plant,
            color: own.multiplyScalar(dusk * (0.8 + random() * 0.35)),
          });
        }
      }
    });
  }
  group.add(soil.mesh(true));
  const heads = { daisy: daisy(), tulip: tulip(), spike: spike(), leafy: leafy() };
  for (const kind of kinds) {
    group.add(copies(heads[kind], plants[kind]));
    const green = new Color(garden.sprout);
    const stems = plants[kind].map(({ place }) => ({ place, color: green }));
    if (kind !== 'leafy') group.add(copies(stem(), stems));
  }
  return group;
}

function copies(
  geometry: BufferGeometry,
  plants: { place: Object3D; color: Color }[],
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, paintMaterial(true), plants.length);
  plants.forEach(({ place, color }, index) => {
    mesh.setMatrixAt(index, place.matrix);
    mesh.setColorAt(index, color);
  });
  return mesh;
}

function drawBed(paint: Paint, at: (across: number, up: number, along: number) => Vector3): void {
  const [w, l, high] = [bedSize.wide / 2, bedSize.long / 2, bedSize.high];
  const [soil, wood] = [new Color(garden.soil), new Color(garden.wood)];
  const corners = [
    [-w, -l],
    [w, -l],
    [w, l],
    [-w, l],
  ] as const;
  corners.forEach(([x, z], index) => {
    const [nextX, nextZ] = corners[(index + 1) % 4] ?? [x, z];
    const [from, to] = [at(x, high, z), at(nextX, high, nextZ)];
    paint.quad([from, to], [at(x, 0, z), at(nextX, 0, nextZ)], wood);
    // The top of the plank, then the soil inside it.
    const inside = [at(x * 0.92, high, z * 0.95), at(nextX * 0.92, high, nextZ * 0.95)] as const;
    paint.quad([from, to], [...inside], wood);
    paint.triangle(inside[0], inside[1], at(0, high, 0), soil);
  });
}

const white = new Color('#ffffff');
const shaded = new Color('#8f8f8f');
const point = (x: number, y: number, z: number) => new Vector3(x, y, z);

function stem(): BufferGeometry {
  const paint = new Paint();
  const [thin, tall] = [0.008, 0.3];
  paint.quad(
    [point(-thin, tall, 0), point(thin, tall, 0)],
    [point(-thin, 0, 0), point(thin, 0, 0)],
    shaded,
  );
  paint.quad(
    [point(0, tall, -thin), point(0, tall, thin)],
    [point(0, 0, -thin), point(0, 0, thin)],
    shaded,
  );
  for (const way of [1, -1]) {
    paint.triangle(
      point(0, 0.03, 0),
      point(way * 0.03, 0.12, 0.025),
      point(way * 0.1, 0.17, 0),
      white,
    );
    paint.triangle(
      point(0, 0.03, 0),
      point(way * 0.03, 0.12, -0.025),
      point(way * 0.1, 0.17, 0),
      shaded,
    );
  }
  return paint.geometry();
}

/** Open petals, facing up so they show from standing height. */
function daisy(): BufferGeometry {
  const paint = new Paint();
  const petals = 6;
  for (let petal = 0; petal < petals; petal++) {
    const at = (turn: number, away: number, up: number) => {
      const angle = ((petal + turn) * 2 * Math.PI) / petals;
      return point(Math.cos(angle) * away, 0.3 + up, Math.sin(angle) * away);
    };
    paint.triangle(at(0, 0.02, 0), at(-0.3, 0.07, 0.015), at(0.3, 0.07, 0.015), shaded);
    const [left, right] = [at(-0.2, 0.125, 0.02), at(0.2, 0.125, 0.02)];
    paint.quad([left, right], [at(-0.3, 0.07, 0.015), at(0.3, 0.07, 0.015)], white);
    paint.triangle(left, right, at(0, 0.145, 0.015), white);
  }
  const middle = circle(7, (cos, sin) => point(cos * 0.03, 0.312, sin * 0.03));
  return paint.fan(point(0, 0.325, 0), middle, new Color('#ffd76a')).geometry();
}

/** A cup with a zigzag edge. */
function tulip(): BufferGeometry {
  const paint = new Paint();
  const petals = 6;
  for (let petal = 0; petal < petals; petal++) {
    const at = (turn: number, away: number, up: number) => {
      const angle = ((petal + turn) * 2 * Math.PI) / petals;
      return point(Math.cos(angle) * away, 0.28 + up, Math.sin(angle) * away);
    };
    const color = petal % 2 ? white : new Color('#c4c4c4');
    paint.triangle(point(0, 0.28, 0), at(-0.5, 0.055, 0.05), at(0.5, 0.055, 0.05), shaded);
    paint.triangle(at(-0.5, 0.055, 0.05), at(0.5, 0.055, 0.05), at(0, 0.045, 0.14), color);
  }
  return paint.geometry();
}

/** Many small flowers up one stem, like lavender. */
function spike(): BufferGeometry {
  const paint = new Paint();
  for (let level = 0; level < 5; level++) {
    const [up, wide] = [0.2 + level * 0.05, 0.05 - level * 0.007];
    const rim = circle(5, (cos, sin) => point(cos * wide, up, sin * wide));
    paint.fan(point(0, up + 0.07, 0), rim, white, shaded);
  }
  return paint.geometry();
}

/** A low rosette, like a lettuce. */
function leafy(): BufferGeometry {
  const paint = new Paint();
  for (const [leaves, away, up, turn] of [
    [7, 0.15, 0.09, 0],
    [5, 0.09, 0.14, 0.4],
  ] as const) {
    for (let leaf = 0; leaf < leaves; leaf++) {
      const at = (side: number, out: number, high: number) => {
        const angle = ((leaf + turn + side) * 2 * Math.PI) / leaves;
        return point(Math.cos(angle) * out, high, Math.sin(angle) * out);
      };
      const [left, right] = [at(-0.4, away * 0.7, up * 0.8), at(0.4, away * 0.7, up * 0.8)];
      paint.triangle(point(0, 0.01, 0), left, right, shaded);
      paint.triangle(left, right, at(0, away, up), white);
    }
  }
  return paint.geometry();
}
