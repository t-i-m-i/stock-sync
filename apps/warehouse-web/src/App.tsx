import { WarehouseItem, WarehouseMovement } from "@stock-sync/contracts";
import { Panel, Shell, SyncInbox, signed, time, useLiveList } from "@stock-sync/ui";

export function App() {
  const items = useLiveList("/api/items", WarehouseItem);
  const movements = useLiveList("/api/movements", WarehouseMovement);

  return (
    <Shell title="Warehouse" subtitle="accounting & inventory app - owns stock movements" accent="#d97706">
      <Panel
        title="Inventory"
        hint="`qty_on_hand` is synced with the shop's `stock`."
        isError={items.isError}
      >
        <table>
          <thead>
            <tr>
              <th>code</th>
              <th>name</th>
              <th className="num">on hand</th>
            </tr>
          </thead>
          <tbody>
            {(items.data ?? []).map((i) => (
              <tr key={i.id}>
                <td>{i.code}</td>
                <td>{i.name}</td>
                <td className="num">
                  <strong>{i.qtyOnHand}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel
        title="Latest movements"
        hint="Local only: deliveries and adjustments made in the warehouse."
        isError={movements.isError}
      >
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>time</th>
              <th>code</th>
              <th>kind</th>
              <th className="num">qty</th>
            </tr>
          </thead>
          <tbody>
            {(movements.data ?? []).map((m) => (
              <tr key={m.id}>
                <td>{m.id}</td>
                <td>{time(m.createdAt)}</td>
                <td>{m.code}</td>
                <td>{m.kind}</td>
                <td className="num">{signed(m.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <SyncInbox />
    </Shell>
  );
}
