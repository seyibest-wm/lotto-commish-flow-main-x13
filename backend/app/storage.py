# app/storage.py
from datetime import date
from typing import List, Tuple
import psycopg
from psycopg.rows import tuple_row

UPSERT_SQL = """
insert into daily_net_sales (user_id, sale_date, game_id, game_name, sub_agent_id, net_sales)
values (%s, %s, %s, %s, %s, %s)
on conflict (user_id, sale_date, sub_agent_id)
do update set net_sales = excluded.net_sales;
"""

DELETE_OLD_SQL = """
delete from daily_net_sales
where user_id = %s
  and sale_date < (current_date - interval '45 days');
"""

def upsert_rows(conn: psycopg.Connection, user_id: str, sale_date: date,
                game_id: int, game_name: str,
                rows: List[Tuple[str, float]]):
    with conn.cursor(row_factory=tuple_row) as cur:
      for sub_agent_id, net_sales in rows:
          cur.execute(UPSERT_SQL, (user_id, sale_date, game_id, game_name, sub_agent_id, net_sales))
      cur.execute(DELETE_OLD_SQL, (user_id,))
    conn.commit()
