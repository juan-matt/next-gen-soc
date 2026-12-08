import { Box } from '@mui/material';
import { useEffect, useRef } from 'react';
import Typed from 'typed.js';

export default function HeaderGreeting() {
  const typedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const typed = new Typed(typedRef.current, {
      strings: [
        'Hi',
        'Halo',
        'Bonjour',
        '你好',
        'こんにちは',
        '안녕하세요',
        'مرحبً'
      ],
      typeSpeed: 100,
      backSpeed: 50,
      backDelay: 3000,
      smartBackspace: false,
      shuffle: true,
      loop: true
    });
    return (): void => {
      typed.destroy();
    };
  }, []);

  return (
    <Box
      ref={typedRef}
      aria-hidden="true"
      className="font-semibold"
      sx={{ color: 'secondary.main' }}
    />
  );
}
