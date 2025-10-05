'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { Button } from './ui/button';
import { useTheme } from './ThemeProvider';
import { useAuth } from './AuthProvider';
import ndkcLogo from '../public/ndkc.png';
// Use imported NDKC PNG as header logo
const notreDameLogo = (ndkcLogo as any)?.src || String(ndkcLogo || '');

export function Header() {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();

  return (
    <header className="w-full bg-card shadow-md border-b border-border">
      <div className="container mx-auto px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <img 
              src={notreDameLogo} 
              alt="Notre Dame of Kidapawan College Logo" 
              className="h-16 w-16 object-contain flex-shrink-0"
            />
            <div className="flex flex-col">
              <h1 className="text-xl font-semibold text-foreground">
                Notre Dame of Kidapawan College
              </h1>
              <p className="text-sm text-muted-foreground">
                RFID Classroom Attendance System
              </p>
            </div>
          </div>
          
          <div className="flex items-center space-x-4">
            {user && (
              <div className="flex items-center space-x-3">
                <div className="text-right">
                  <p className="text-sm font-medium text-foreground">{user.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">
                    {user.role} {user.department && `• ${user.department}`}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={logout}
                  className="text-xs"
                >
                  Sign Out
                </Button>
              </div>
            )}
            
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              className="h-9 w-9"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
              <span className="sr-only">Toggle theme</span>
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}