import { ThemeToggleButton } from '../../components/navigation/AppShell';
import { useTheme } from '../../context/ThemeContext';
import './auth-theme-toggle.css';

export function AuthThemeToggle() {
  const { isDark } = useTheme();
  return (
    <ThemeToggleButton
      className="auth-theme-toggle"
      aria-label={isDark ? 'Dark Mode, switch to Light Mode' : 'Light Mode, switch to Dark Mode'}
    />
  );
}
