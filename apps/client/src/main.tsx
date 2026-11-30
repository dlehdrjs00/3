import { render } from 'preact';
import { App } from './App.tsx';
import './styles/base.css';
import './styles/lobby.css';
import './styles/past.css';
import './styles/future.css';
import './styles/catalog.css';

render(<App />, document.getElementById('app')!);
