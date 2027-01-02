import { useEffect } from 'react';
import { open, useCheck } from '../check';
import Choose from './Choose';
import Results from './Results';
import Working from './Working';

export default function Check({ name }: { name: string }) {
  const { phase, owner } = useCheck();
  useEffect(() => { open(name); }, [name]);
  if (owner !== name) return null;
  return (
    <>
      <header className="page-head"><div><p className="kicker">Check my app</p><h1>Hi, {name}!</h1></div></header>
      {phase === 'choose' && <Choose />}
      {phase === 'working' && <Working />}
      {phase === 'results' && <Results />}
    </>
  );
}
