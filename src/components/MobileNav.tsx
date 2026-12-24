import { sections, SymbolIcon } from './Brand';
import type { PageId } from '../types';

interface Props {
  active: PageId;
  onNav: (id: PageId) => void;
}

export function MobileNav({ active, onNav }: Props) {
  return (
    <nav aria-label="主要功能" className="hh-mobile-nav">
      {sections.map(({id, short}) =>
        <button key={id} aria-current={active === id ? 'page' : undefined} onClick={() => onNav(id)}>
          <SymbolIcon name={id} size={21} />{short}
        </button>
      )}
    </nav>
  );
}
