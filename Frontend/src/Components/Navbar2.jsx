import styles from '../Styles/navbar2.module.css'

const Navbar2 = () => {
  return (
    <header className={styles.navbar2}>
      <div className={styles.brand}>
        <span className={styles.brandMark} aria-hidden="true">B</span>
        <div className={styles.brandDetails}>
          <span className={styles.brandCaption}>STORE MANAGEMENT</span>
          <span className={styles.Brandname}>Bindya Interiors</span>
        </div>
      </div>
      <div className={styles.accountActions}>
        <div className={styles.loggedinuser} aria-label="Signed in user">
          <span className={styles.userAvatar} aria-hidden="true">
            U
          </span>
          <span className={styles.userDetails}>
            <span className={styles.userName}>Public access</span>
            <span className={styles.userRole}>Full workspace</span>
          </span>
        </div>
      </div>
    </header>
  )
}

export default Navbar2