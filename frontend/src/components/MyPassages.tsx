import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../auth';
import { describeError, request } from '../api';
import { messageSchema, pageSchema, paragraphSchema } from '../types';
import type { Paragraph } from '../types';
import { Notice } from './Notice';

export function MyPassages() {
  const { token } = useAuth();
  const [passages, setPassages] = useState<Paragraph[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    request(`paragraphs/?mine=true&page=${page}`, pageSchema(paragraphSchema), token, {
      signal: controller.signal,
    }).then(result => {
      setPassages(result.results);
      setHasNext(result.next !== null);
    }).catch(problem => {
      if (!controller.signal.aborted) setError(describeError(problem));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, page, refresh]);

  function clearForm() {
    setEditingId(null);
    setTitle('');
    setText('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!title.trim() || text.trim().length < 20) {
      setError('Enter a title and at least 20 characters of passage text.');
      return;
    }
    setBusy(true);
    try {
      await request(
        editingId === null ? 'paragraphs/' : `paragraphs/${editingId}/`,
        paragraphSchema,
        token,
        { method: editingId === null ? 'POST' : 'PATCH', body: { title, text } },
      );
      setMessage(editingId === null ? 'Passage created. Choose it in the race lobby.' : 'Passage saved.');
      clearForm();
      setRefresh(previous => previous + 1);
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function deletePassage(passage: Paragraph) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await request(`paragraphs/${passage.id}/`, messageSchema, token, { method: 'DELETE' });
      setMessage(result.detail);
      setPassages(previous => previous.filter(item => item.id !== passage.id));
      if (editingId === passage.id) clearForm();
      if (passages.length === 1 && page > 1) setPage(previous => previous - 1);
      else setRefresh(previous => previous + 1);
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="arena my-passages">
      <div className="page-heading">
        <div>
          <h1>My passages</h1>
          <p className="muted">Create your own typing passages and choose them when hosting a race.</p>
        </div>
      </div>
      <Notice message={error} />
      {message && <p role="status">{message}</p>}
      <div className="passage-library-grid">
        <section className="panel" aria-labelledby="passage-editor-title">
          <h2 id="passage-editor-title">{editingId === null ? 'Create a passage' : 'Edit passage'}</h2>
          <form onSubmit={save} aria-busy={busy}>
            <label htmlFor="custom-passage-title">Title</label>
            <input
              id="custom-passage-title"
              maxLength={100}
              required
              value={title}
              disabled={busy}
              onChange={event => setTitle(event.target.value)}
            />
            <label htmlFor="custom-passage-text">Passage text</label>
            <textarea
              id="custom-passage-text"
              className="passage-editor-text"
              rows={9}
              minLength={20}
              maxLength={2000}
              required
              value={text}
              disabled={busy}
              aria-describedby="custom-passage-help"
              onChange={event => setText(event.target.value)}
            />
            <p className="input-help" id="custom-passage-help">{text.length} / 2,000 characters. Minimum 20 characters.</p>
            <div className="passage-library-actions">
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? 'Please wait…' : editingId === null ? 'Create passage' : 'Save changes'}
              </button>
              {editingId !== null && (
                <button type="button" className="button subtle" disabled={busy} onClick={clearForm}>Cancel edit</button>
              )}
            </div>
          </form>
        </section>
        <section className="panel" aria-labelledby="saved-passages-title">
          <h2 id="saved-passages-title">Your saved passages</h2>
          {loading ? <p role="status">Loading passages…</p> : passages.length === 0 ? (
            <p className="muted">No custom passages yet. Create your first one using the form.</p>
          ) : (
            <div className="saved-passages-list">
              {passages.map(passage => (
                <article className="saved-passage" key={passage.id}>
                  <h3>{passage.title}</h3>
                  <p className="muted">{passage.text.length} characters</p>
                  <p className="saved-passage-preview">{passage.text}</p>
                  <div className="passage-library-actions">
                    <button type="button" className="button subtle" disabled={busy} onClick={() => {
                      setEditingId(passage.id);
                      setTitle(passage.title);
                      setText(passage.text);
                      setError('');
                      setMessage('');
                    }}>Edit<span className="screen-reader-only"> {passage.title}</span></button>
                    <button type="button" className="button subtle passage-delete-button" disabled={busy} onClick={() => void deletePassage(passage)}>
                      Delete<span className="screen-reader-only"> {passage.title}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="passage-library-actions passage-pagination">
            <button type="button" className="button subtle" disabled={page === 1 || busy || loading} onClick={() => setPage(previous => previous - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" className="button subtle" disabled={!hasNext || busy || loading} onClick={() => setPage(previous => previous + 1)}>Next</button>
          </div>
        </section>
      </div>
    </div>
  );
}
