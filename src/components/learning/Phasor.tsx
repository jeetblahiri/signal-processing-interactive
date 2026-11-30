import type { Point } from '../../lib/signal-engine/types';
import { fmt } from '../studio/Inspector';
export default function Phasor({ points, tip }: { points: Point[]; tip: Point }) {
  const box = 145,
    scale = 50,
    cx = (v: number) => box + scale * v,
    cy = (v: number) => box - scale * v;
  return (
    <figure className="lesson-chart phasor">
      <figcaption>Complex plane at the time cursor</figcaption>
      <svg
        role="img"
        aria-label={'Complex phasor with real part ' + fmt(tip.x) + ' and imaginary part ' + fmt(tip.y)}
        viewBox="0 0 290 290"
      >
        {[-2, -1, 0, 1, 2].map((v) => (
          <g key={v}>
            <path d={`M${cx(v)} 34V256 M34 ${cy(v)}H256`} stroke={v === 0 ? '#757c95' : '#383e52'} />
            {v !== 0 && (
              <>
                <text x={cx(v)} y={box + 15} textAnchor="middle">
                  {v}
                </text>
                <text x={box - 9} y={cy(v) + 4} textAnchor="end">
                  {v}
                </text>
              </>
            )}
          </g>
        ))}
        <text x="256" y={box - 8}>
          Re
        </text>
        <text x={box + 7} y="26">
          Im
        </text>
        <polyline
          points={points.map((v) => cx(v.x) + ',' + cy(v.y)).join(' ')}
          stroke="#aa92ff"
          strokeWidth="2"
          fill="none"
        />
        <path d={`M${box} ${box}L${cx(tip.x)} ${cy(tip.y)}`} stroke="#50d5c2" strokeWidth="2.5" />
        <circle cx={cx(tip.x)} cy={cy(tip.y)} r="4" fill="#50d5c2" />
      </svg>
      <div className="lc-inspect">
        Re = {fmt(tip.x)} · Im = {fmt(tip.y)}
      </div>
    </figure>
  );
}
