import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useKernel, select } from '../../kernel/index.js';
import { useMotion } from '../../hooks/useMotion.js';

const WHERE = { v: 'beside', h: 'below' };

/** Says where the next window will land, for as long as that has been chosen. */
export function SplitPreferenceHint() {
  const preference = useKernel(select.splitPreference);
  const motionSettings = useMotion();
  const where = WHERE[preference];

  return (
    <AnimatePresence>
      {where && (
        <motion.div
          key="split-preference"
          data-split-preference={preference}
          className="pointer-events-none absolute bottom-2 left-1/2 z-[1450] whitespace-nowrap border px-2.5 py-1 text-[11px]"
          style={{
            x: '-50%',
            backgroundColor: 'var(--theme-surface)',
            borderColor: 'var(--theme-accent)',
            borderRadius: 'var(--theme-radius)',
            color: 'var(--theme-text)',
          }}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={motionSettings.tween('fast')}
        >
          Next window: {where}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default SplitPreferenceHint;
