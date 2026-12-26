import { createRoot } from 'react-dom/client'
import { StoreProvider, useStore } from '../../src/lib/store'
import type { Account } from '../../src/lib/types'
const b = { id:'synthetic-b',patientId:'self-b',email:'b@example.test',name:'Fixture B',role:'pasien',isSubscriber:false } as Account
function Fixture() {
  const store = useStore()
  return <main data-testid="store-active"><span data-testid="account">{store.account?.email ?? 'guest'}</span><button onClick={()=>store.login(b)}>Synthetic login B</button><button onClick={()=>store.logout()}>Synthetic logout</button></main>
}
createRoot(document.querySelector('#root')!).render(<StoreProvider><Fixture/></StoreProvider>)
