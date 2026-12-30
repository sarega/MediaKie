import React from 'react';
import {Moon, Sun} from 'lucide-react';
import type {AppTheme} from '../types';
import {ui} from '../i18n';

export function ThemeButton({theme, onChange}:{theme:AppTheme; onChange:(theme:AppTheme)=>void}) {
  const dark = theme === 'dark';
  const name = dark ? ui('Switch to light theme') : ui('Switch to dark theme');
  return <button type="button" className="studio-theme" data-tip="" aria-label={name}
    onClick={()=>onChange(dark ? 'light' : 'dark')}>
    {dark ? <Sun size={17}/> : <Moon size={17}/>}
  </button>;
}
