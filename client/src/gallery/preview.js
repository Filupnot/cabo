// Renders the real app for one gallery story, with no server connection.
import { mount } from 'svelte';
import '../app.css';
import App from '../App.svelte';
import { net } from '../lib/net.svelte.js';
import { stories } from './fixtures.js';

const name = new URLSearchParams(location.search).get('story');
const story = stories[name];
if (story) {
  net.connected = true;
  net.state = story();
  mount(App, { target: document.getElementById('app') });
} else {
  document.body.textContent = `Unknown story: ${name}`;
}
