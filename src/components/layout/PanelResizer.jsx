import { useRef, useState } from 'react';
import { DEFAULT_PANEL_WIDTH, clampPanelWidth, savePanelWidth } from '../../lib/panelWidth';

// 채팅과 오른쪽 패널 사이의 6점 손잡이. 드래그 중에는 React 상태를 거치지 않고
// .app 의 CSS 변수만 바꿔서 채팅 목록 전체가 다시 그려지지 않게 한다.
export default function PanelResizer() {
  const ref = useRef(null);
  const [dragging, setDragging] = useState(false);

  const apply = (w) => {
    const next = clampPanelWidth(w);
    ref.current?.closest('.app')?.style.setProperty('--right-w', `${next}px`);
    return next;
  };
  const currentWidth = () => ref.current.parentElement.getBoundingClientRect().width;

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e) => { if (dragging) apply(window.innerWidth - e.clientX); };
  const onPointerEnd = () => {
    if (!dragging) return;
    setDragging(false);
    savePanelWidth(clampPanelWidth(currentWidth()));
  };
  const onKeyDown = (e) => {
    const step = { ArrowLeft: 24, ArrowRight: -24 }[e.key];
    if (!step) return;
    e.preventDefault();
    savePanelWidth(apply(currentWidth() + step));
  };

  return (
    <button
      ref={ref}
      type="button"
      className={'panel-resizer' + (dragging ? ' dragging' : '')}
      aria-label="패널 너비 조절"
      title="드래그해서 너비 조절 · 더블클릭하면 기본 너비"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onDoubleClick={() => savePanelWidth(apply(DEFAULT_PANEL_WIDTH))}
      onKeyDown={onKeyDown}
    >
      <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true">
        <circle cx="2" cy="2" r="1.2" /><circle cx="6" cy="2" r="1.2" />
        <circle cx="2" cy="7" r="1.2" /><circle cx="6" cy="7" r="1.2" />
        <circle cx="2" cy="12" r="1.2" /><circle cx="6" cy="12" r="1.2" />
      </svg>
    </button>
  );
}
