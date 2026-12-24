import { mount } from 'svelte'
import App from './App.svelte'
import './style.css'

const target = document.getElementById('application')
if (!target) throw new Error('The page has no place for the game.')
mount(App, { target })
