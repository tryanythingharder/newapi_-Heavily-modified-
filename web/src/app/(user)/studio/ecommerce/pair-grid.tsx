import type { ReactNode } from 'react';
import { shortName, type Shot, type Target } from './plan';
import s from './shop.module.css';

export function ReviewGrid({view, items, children}: {view: string; items: Target[]; children: (target: Target) => ReactNode}) {
    const models = new Map<string, Shot>();
    const rows = new Map<string, { garment: Shot; cells: Map<string, Target[]> }>();
    const other: Target[] = [];
    if (view === '矩阵') for (const item of items) {
        const garment = item.refs.find(ref => ref.role === 'garment');
        const model = item.refs.find(ref => ref.role === 'model');
        if (!garment || !model) { other.push(item); continue; }
        models.set(model.id, model);
        if (!rows.has(garment.id)) rows.set(garment.id, { garment, cells: new Map() });
        const cells = rows.get(garment.id)!.cells;
        if (!cells.has(model.id)) cells.set(model.id, []);
        cells.get(model.id)!.push(item);
    }
    if (!rows.size) return <div className={s.review} data-view={view}>{items.map(children)}</div>;
    const columns = [...models.values()];
    return <div className={s.resultTable}>
        <table aria-label="按款式与模特审片">
            <thead><tr><th>款式 / 模特</th>{columns.map(m => <th key={m.id} scope="col">{shortName(m)}</th>)}</tr></thead>
            <tbody>{[...rows.values()].map(({garment,cells}) => <tr key={garment.id}>
                <th scope="row">{shortName(garment)}</th>
                {columns.map(m => <td key={m.id} data-name={shortName(m)} data-empty={!cells.has(m.id)}>
                    <div className={s.review} data-view={view}>{cells.get(m.id)?.map(children) ?? '—'}</div>
                </td>)}
            </tr>)}</tbody>
        </table>
        {other.length>0 && <div className={s.review} data-view={view}>{other.map(children)}</div>}
    </div>;
}

export { BatchBoard as PairGrid } from './batch-board';
