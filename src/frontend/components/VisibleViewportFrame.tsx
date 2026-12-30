import React, { useLayoutEffect, useState } from 'react';

const readFrame = (): React.CSSProperties => {
  const v = window.visualViewport;
  if (!v) return { inset: 0 };
  return {
    left: v.offsetLeft,
    top: v.offsetTop,
    width: v.width * v.scale,
    height: v.height * v.scale,
    transform: v.scale === 1 ? undefined : `scale(${1 / v.scale})`,
    transformOrigin: '0 0',
  };
};

/**
 * fixed inset-0 の中に置き、中身を「いま実際に見えている範囲」の中央に出す枠。
 * 画面を拡大していると fixed の中央は見えている範囲の外になりうるため、
 * 見えている範囲に合わせて動かし、大きさも拡大前と同じに保つ。
 */
export const VisibleViewportFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [frame, setFrame] = useState<React.CSSProperties>(readFrame);

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setFrame(readFrame());
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return (
    <div className="absolute flex items-center justify-center p-4" style={frame}>
      {children}
    </div>
  );
};
