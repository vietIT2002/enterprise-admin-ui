// A typical first draft of an orders page, with the mistakes docs/scan.md shows. tests/scan.test.mjs checks that the
// output in the docs is what the scan prints for this file.
import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { deleteOrder, fetchOrders } from '@/lib/orders'

export function OrdersPage() {
  const { data: orders = [] } = useQuery({ queryKey: ['orders'], queryFn: fetchOrders })
  return (
    <main className="space-y-4 p-6">
      <h1 className="text-xl font-semibold">Orders</h1>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="text-left uppercase tracking-wide">Order</th>
            <th className="text-left uppercase tracking-wide">Total</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>{order.number}</td>
              <td className="px-3">{order.total.toLocaleString()} ₫</td>
              <td>
                <button onClick={() => deleteOrder(order.id)}>
                  <Trash2 className="size-4" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  )
}
