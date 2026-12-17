import type { ArtRegion, NumberArt } from '@/lib/number-art';

const center = 120;
const directions = Array.from({ length: 6 }, (_, index) => index * Math.PI / 3);

function radialPoint(angle: number, across: number, outward: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: center + across * cos + outward * sin,
    y: center + across * sin - outward * cos,
  };
}

function pathPoint(angle: number) {
  return (across: number, outward: number) => {
    const { x, y } = radialPoint(angle, across, outward);
    return `${x.toFixed(2)} ${y.toFixed(2)}`;
  };
}

const petals = directions.map((angle, index) => {
  const p = pathPoint(angle);
  return {
    id: `inner-petal-${index + 1}`,
    label: `Inner petal ${index + 1}`,
    color: index % 2 + 1,
    ...radialPoint(angle, 0, 43),
    path: [
      `M${p(0, 23)} C${p(-19, 28)} ${p(-29, 45)} ${p(-22, 60)}`,
      `Q${p(-11, 51)} ${p(0, 62)} Q${p(11, 51)} ${p(22, 60)}`,
      `C${p(29, 45)} ${p(19, 28)} ${p(0, 23)} Z`,
    ].join(' '),
  };
});

const petalTips = directions.map((angle, index) => {
  const p = pathPoint(angle);
  return {
    id: `petal-tip-${index + 1}`,
    label: `Petal tip ${index + 1}`,
    color: 3,
    ...radialPoint(angle, 0, 73),
    path: [
      `M${p(-22, 60)} C${p(-16, 77)} ${p(-6, 81)} ${p(0, 97)}`,
      `C${p(6, 81)} ${p(16, 77)} ${p(22, 60)}`,
      `Q${p(11, 51)} ${p(0, 62)} Q${p(-11, 51)} ${p(-22, 60)} Z`,
    ].join(' '),
  };
});

const leafDirections = directions.map((angle) => angle + Math.PI / 6);
const leaves = leafDirections.map((angle, index) => {
  const p = pathPoint(angle);
  return {
    id: `leaf-${index + 1}`,
    label: `Outer leaf ${index + 1}`,
    color: 4,
    ...radialPoint(angle, 0, 88),
    path: `M${p(0, 64)} C${p(-7, 74)} ${p(-14, 87)} ${p(-9, 98)} Q${p(-6, 104)} ${p(0, 112)} Q${p(6, 104)} ${p(9, 98)} C${p(14, 87)} ${p(7, 74)} ${p(0, 64)} Z`,
  };
});

const centerFlowerPath = [
  `M${pathPoint(-Math.PI / 6)(0, 15)}`,
  ...directions.map((angle) => {
    const p = pathPoint(angle);
    const nextValley = pathPoint(angle + Math.PI / 6)(0, 15);
    return `C${p(-10, 23)} ${p(10, 23)} ${nextValley}`;
  }),
  'Z',
].join(' ');

export const mandala = {
  id: 'onboarding-mandala',
  title: 'Mandala',
  category: 'mandala',
  size: center * 2,
  lineWidth: 1.65,
  palette: ['#F293B4', '#B29AE6', '#F6AE87', '#76CDB9', '#FFD16D'],
  gradients: [
    ['#FFD4D9', '#DC6CA0'],
    ['#E7D7FF', '#8A73CC'],
    ['#FFE0BB', '#E99082'],
    ['#CAF4DB', '#45A9A2'],
    ['#FFF0AD', '#F3A654'],
  ],
  regions: [
    ...petals.filter(({ color }) => color === 1),
    ...petals.filter(({ color }) => color === 2),
    ...petalTips,
    ...leaves,
    {
      id: 'center',
      label: 'Center flower',
      color: 5,
      x: center,
      y: center,
      path: centerFlowerPath,
    },
  ],
  details: [
    ...directions.map((angle) => {
      const p = pathPoint(angle);
      return [
        `M${p(-15, 47)} Q${p(-13, 37)} ${p(-6, 34)} M${p(15, 47)} Q${p(13, 37)} ${p(6, 34)}`,
        `M${p(-5, 80)} Q${p(-1, 84)} ${p(0, 88)} Q${p(1, 84)} ${p(5, 80)}`,
      ].join(' ');
    }),
    ...leafDirections.map((angle) => {
      const p = pathPoint(angle);
      return `M${p(0, 71)} L${p(0, 79)} M${p(-5, 96)} Q${p(0, 98)} ${p(0, 105)} Q${p(0, 98)} ${p(5, 96)}`;
    }),
  ],
} satisfies NumberArt & { regions: (ArtRegion & { label: string })[] };
