import { useRef, useState, type PointerEvent } from 'react';
import { FULL_CROP, moveCorner, type Corner, type CropBox } from '../photo/math';

const CORNERS: Corner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

// Places an element over the part of the photo a crop box covers.
export const cropBoxStyle = (box: CropBox) => ({
  left: `${box.left * 100}%`,
  top: `${box.top * 100}%`,
  width: `${(box.right - box.left) * 100}%`,
  height: `${(box.bottom - box.top) * 100}%`,
});

// Drag the four corners to keep only the receipt. Positions are fractions of the
// upright photo, so the crop applies the same way when the photo is processed.
export function CropView({
  src,
  initial,
  onDone,
  onCancel,
}: {
  src: string;
  initial: CropBox;
  onDone: (crop: CropBox) => void;
  onCancel: () => void;
}) {
  const [crop, setCrop] = useState(initial);
  const [dragging, setDragging] = useState<Corner | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  function start(corner: Corner, e: PointerEvent<HTMLElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(corner);
  }

  function move(e: PointerEvent<HTMLElement>) {
    if (!dragging || !stage.current) return;
    const r = stage.current.getBoundingClientRect();
    setCrop((c) => moveCorner(c, dragging, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
  }

  const boxStyle = cropBoxStyle(crop);

  return (
    <div className="crop">
      <p>Drag the corners so the box covers only the receipt.</p>
      <div className="crop-stage" ref={stage}>
        <img src={src} alt="Receipt photo to crop" draggable={false} />
        {/* The shade is clipped to the photo; the handles are not, so they stay whole at the edges. */}
        <div className="crop-clip">
          <div className="crop-box" style={boxStyle} />
        </div>
        <div className="crop-handles" style={boxStyle}>
          {CORNERS.map((corner) => (
            <span
              key={corner}
              className={`crop-handle ${corner}`}
              role="slider"
              aria-label={`${corner.replace('-', ' ')} corner`}
              aria-valuenow={Math.round((corner.includes('left') ? crop.left : crop.right) * 100)}
              onPointerDown={(e) => start(corner, e)}
              onPointerMove={move}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
            />
          ))}
        </div>
      </div>
      <div className="actions">
        <button type="button" className="primary" onClick={() => onDone(crop)}>
          Done
        </button>
        <button type="button" onClick={() => setCrop(FULL_CROP)}>
          Use whole photo
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
