-- store one first-completion date per task
CREATE TABLE task_completions (
  task_id INTEGER PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ NOT NULL
);

-- older DONE tasks have no status history, so use their last saved timestamp
INSERT INTO task_completions (task_id, completed_at)
SELECT id, updated_at
FROM tasks
WHERE status = 'DONE';

CREATE FUNCTION record_first_task_completion()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO task_completions (task_id, completed_at)
  VALUES (NEW.id, NEW.updated_at)
  ON CONFLICT (task_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- covers tasks created as DONE by the seed and tasks moved to DONE by the API
CREATE TRIGGER record_task_completion
AFTER INSERT OR UPDATE OF status ON tasks
FOR EACH ROW
WHEN (NEW.status = 'DONE')
EXECUTE FUNCTION record_first_task_completion();