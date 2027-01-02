import { Component, type ReactNode } from 'react';

/** If a screen ever breaks, say so and offer a way back. Never an empty window. */
export default class Safety extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="standalone narrow">
        <h1>Something went wrong</h1>
        <p>Your project was not changed by this screen.</p>
        <div className="row"><button type="button" className="btn btn-primary" onClick={() => { location.hash = '#/'; location.reload(); }}>Open VibeGuard again</button></div>
      </main>
    );
  }
}
