import React, { useState, useEffect } from 'react';
import UI1 from './UI1.jsx';

const App = () => {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // If it's a mobile device, show the warning message
  if (isMobile) {
    return (
      <div style={styles.container}>
        <div style={styles.card}>
          <h1>🖥️ Desktop Only</h1>
          <p>This website is not currently optimized for mobile devices.</p>
          <p>Please switch to a <strong>PC or Laptop</strong> for the best experience.</p>
        </div>
      </div>
    );
  }

  // If it's a PC, show the actual app
  return (
    <div>
      <UI1 />
    </div>
  );
};

// Simple inline styles for the warning
const styles = {
  container: {
    height: '100vh',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f4f4f9',
    padding: '20px',
    textAlign: 'center',
    fontFamily: 'sans-serif'
  },
  card: {
    padding: '40px',
    borderRadius: '12px',
    backgroundColor: '#fff',
    boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
    maxWidth: '400px'
  }
};

export default App;