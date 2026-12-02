-- each mission gets one completion post, even if a request is retried
CREATE UNIQUE INDEX posts_one_completion_per_mission
ON posts (mission_id)
WHERE kind = 'milestone';