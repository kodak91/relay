// 오른쪽 패널(컨펌 대기 · 내 태스크) 폭 — 기기별로 기억한다.
const KEY = 'relay_right_panel_width';
export const DEFAULT_PANEL_WIDTH = 442;
const MIN = 280;
const MAX = 720;

export const clampPanelWidth = (w) => Math.round(Math.min(MAX, Math.max(MIN, w)));

export function readPanelWidth() {
  try {
    const saved = Number(localStorage.getItem(KEY));
    return saved ? clampPanelWidth(saved) : DEFAULT_PANEL_WIDTH;
  } catch {
    return DEFAULT_PANEL_WIDTH;
  }
}

export function savePanelWidth(w) {
  try { localStorage.setItem(KEY, String(w)); } catch { /* 저장 실패는 무시 */ }
}
