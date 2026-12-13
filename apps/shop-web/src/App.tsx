import { ShopOrder, ShopProduct } from "@stock-sync/contracts";
import { Panel, Shell, SyncInbox, time, useLiveList } from "@stock-sync/ui";

export function App() {
  const products = useLiveList("/api/products", ShopProduct);
  const orders = useLiveList("/api/orders", ShopOrder);

  return (
    <Shell title="Shop" subtitle="e-commerce app - sells products, owns orders" accent="#2563eb">
      <Panel
        title="Products"
        hint="`stock` is synced with the warehouse's `qty_on_hand`."
        isError={products.isError}
      >
        <table>
          <thead>
            <tr>
              <th>sku</th>
              <th>title</th>
              <th className="num">price</th>
              <th className="num">stock</th>
            </tr>
          </thead>
          <tbody>
            {(products.data ?? []).map((p) => (
              <tr key={p.id}>
                <td>{p.sku}</td>
                <td>{p.title}</td>
                <td className="num">${(p.priceCents / 100).toFixed(2)}</td>
                <td className="num">
                  <strong>{p.stock}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel
        title="Latest orders"
        hint="Local only: orders are never sent to the warehouse."
        isError={orders.isError}
      >
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>time</th>
              <th>sku</th>
              <th className="num">qty</th>
            </tr>
          </thead>
          <tbody>
            {(orders.data ?? []).map((o) => (
              <tr key={o.id}>
                <td>{o.id}</td>
                <td>{time(o.createdAt)}</td>
                <td>{o.sku}</td>
                <td className="num">{o.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <SyncInbox />
    </Shell>
  );
}
