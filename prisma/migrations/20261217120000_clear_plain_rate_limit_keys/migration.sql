-- Las claves viejas tienen IP y emails en texto plano; las nuevas son un HMAC.
-- Solo se pierden los contadores en curso, que duran como máximo una hora.
DELETE FROM "RateLimit";
