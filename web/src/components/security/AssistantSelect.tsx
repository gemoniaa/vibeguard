import { useEffect, useState } from 'react';
import { api, type FixMateStatus } from '../../api';
import { set, useStore } from '../../lib/store';

export function AssistantSelect() {
  const { assistant } = useStore();
  const [list, setList] = useState<FixMateStatus['assistants']>([]);
  useEffect(() => { api.fixmate<FixMateStatus>({ action: 'status' }).then((s) => setList(s.assistants), () => setList([])); }, []);
  return <select value={assistant} onChange={(e) => set({ assistant: e.target.value })}>{list.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>;
}
