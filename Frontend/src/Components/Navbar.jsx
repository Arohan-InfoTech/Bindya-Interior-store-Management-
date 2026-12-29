import styles from '../Styles/navbar.module.css'
import { NavLink } from 'react-router-dom'

const items = [
  { label: 'Dashboard', initial: 'D', to: '/dashboard' },
  { label: 'Quotations', initial: 'Q', to: '/dashboard/quotations' },
  { label: 'Manage Stock', initial: 'S', to: '/dashboard/stock' },
  { label: 'Billing', initial: 'B', to: '/dashboard/billing' },
  { label: 'Purchase Status', initial: 'P', to: '/dashboard/purchase-status' },
]

const Navbar = () => {
  return (
    <details className={styles.navbar} open>
      <summary className={styles.brand} aria-controls="main-navigation">
        <div className={styles.logoMark}>S</div>
        <div className={styles.brandText}>
          <span className={styles.brandName}>Store</span>
          <span className={styles.brandCaption}>MANAGEMENT</span>
        </div>
        <span className={styles.menuToggle} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </summary>

      <nav id="main-navigation" className={styles.navigation} aria-label="Main navigation">
        <span className={styles.sectionLabel}>WORKSPACE</span>
        {items.map((item) => (
          <NavLink
            className={({ isActive }) => (
              isActive ? `${styles.navItem} ${styles.active}` : styles.navItem
            )}
            to={item.to}
            key={item.label}
            title={item.label}
          >
            <span className={styles.itemIcon} aria-hidden="true">{item.initial}</span>
            <span className={styles.itemLabel}>{item.label}</span>
            <span className={styles.itemArrow} aria-hidden="true">›</span>
          </NavLink>
        ))}
      </nav>
    </details>
  )
}

export default Navbar
