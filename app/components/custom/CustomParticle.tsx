import { useState } from 'react';
import Particles from 'react-tsparticles';

export default function CustomParticle() {
  const [path] = useState(
    () => `/particles/${Math.floor(Math.random() * 3) + 1}.json`
  );

  return <Particles url={path} />;
}
