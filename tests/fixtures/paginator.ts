/**
 * Port of tests/TestCode/Paginator.php of cognitive-code-analysis (PHP).
 * Same methods, statements and line numbers per method, so that the counts can be compared.
 */
export class Paginator implements Countable, IteratorAggregate
{
    static readonly HINT_ENABLE_DISTINCT = 'paginator.distinct.enable';

    private readonly query: Query;
    private useOutputWalkers: boolean | null = null;
    private cachedCount: number | null = null;

    /** @param fetchJoinCollection Whether the query joins a collection (true by default). */
    constructor(
        query: Query | QueryBuilder,
        private readonly fetchJoinCollection = true,
    ) {
        if (query instanceof QueryBuilder) {
            query = query.getQuery();
        }

        this.query = query;
    }

    /**
     * Returns the query.
     */
    getQuery(): Query
    {
        return this.query;
    }

    /**
     * Returns whether the query joins a collection.
     */
    getFetchJoinCollection(): boolean
    {
        return this.fetchJoinCollection;
    }

    /**
     * Returns whether the paginator will use an output walker.
     */
    getUseOutputWalkers(): boolean | null
    {
        return this.useOutputWalkers;
    }

    /**
     * Sets whether the paginator will use an output walker.
     */
    setUseOutputWalkers(useOutputWalkers: boolean | null): this
    {
        this.useOutputWalkers = useOutputWalkers;

        return this;
    }

    count(): number
    {
        if (this.cachedCount === null) {
            try {
                this.cachedCount = arraySum(arrayMap('current', this.getCountQuery().getScalarResult())) as number;
            } catch {
                this.cachedCount = 0;
            }
        }

        return this.cachedCount;
    }

    /**
     * {@inheritDoc}
     */
    getIterator(): Traversable
    {
        const offset = this.query.getFirstResult();
        const length = this.query.getMaxResults();

        if (this.fetchJoinCollection && length !== null) {
            const subQuery = this.cloneQuery(this.query);

            if (this.useOutputWalker(subQuery)) {
                subQuery.setHint(Query.HINT_CUSTOM_OUTPUT_WALKER, LimitSubqueryOutputWalker);
            } else {
                this.appendTreeWalker(subQuery, LimitSubqueryWalker);
                this.unbindUnusedQueryParams(subQuery);
            }

            subQuery.setFirstResult(offset).setMaxResults(length);

            const foundIdRows = subQuery.getScalarResult();

            // don't do this for an empty id array
            if (foundIdRows === []) {
                return new ArrayIterator([]);
            }

            const whereInQuery = this.cloneQuery(this.query);
            const ids          = arrayMap('current', foundIdRows);

            this.appendTreeWalker(whereInQuery, WhereInWalker);
            whereInQuery.setHint(WhereInWalker.HINT_PAGINATOR_HAS_IDS, true);
            whereInQuery.setFirstResult(0).setMaxResults(null);
            whereInQuery.setCacheable(this.query.isCacheable());

            const databaseIds = this.convertWhereInIdentifiersToDatabaseValues(ids);
            whereInQuery.setParameter(WhereInWalker.PAGINATOR_ID_ALIAS, databaseIds);

            var result = whereInQuery.getResult(this.query.getHydrationMode());
        } else {
            var result = this.cloneQuery(this.query)
                .setMaxResults(length)
                .setFirstResult(offset)
                .setCacheable(this.query.isCacheable())
                .getResult(this.query.getHydrationMode());
        }

        return new ArrayIterator(result);
    }

    private cloneQuery(query: Query): Query
    {
        const cloneQuery = clone(query);

        cloneQuery.setParameters(clone(query.getParameters()));
        cloneQuery.setCacheable(false);

        for (const [name, value] of query.getHints()) {
            cloneQuery.setHint(name, value);
        }

        return cloneQuery;
    }

    /**
     * Determines whether to use an output walker for the query.
     */
    private useOutputWalker(query: Query): boolean
    {
        if (this.useOutputWalkers === null) {
            return Boolean(query.getHint(Query.HINT_CUSTOM_OUTPUT_WALKER)) === false;
        }

        return this.useOutputWalkers;
    }

    /**
     * Appends a custom tree walker to the tree walkers hint.
     */
    private appendTreeWalker(query: Query, walkerClass: string): void
    {
        let hints = query.getHint(Query.HINT_CUSTOM_TREE_WALKERS);

        if (hints === false) {
            hints = [];
        }

        hints.push(walkerClass);
        query.setHint(Query.HINT_CUSTOM_TREE_WALKERS, hints);
    }

    /**
     * Returns Query prepared to count.
     */
    private getCountQuery(): Query
    {
        const countQuery = this.cloneQuery(this.query);

        if (! countQuery.hasHint(CountWalker.HINT_DISTINCT)) {
            countQuery.setHint(CountWalker.HINT_DISTINCT, true);
        }

        if (this.useOutputWalker(countQuery)) {
            const platform = countQuery.getEntityManager().getConnection().getDatabasePlatform(); // law of demeter win

            const rsm = new ResultSetMapping();
            rsm.addScalarResult(this.getSQLResultCasing(platform, 'dctrn_count'), 'count');

            countQuery.setHint(Query.HINT_CUSTOM_OUTPUT_WALKER, CountOutputWalker);
            countQuery.setResultSetMapping(rsm);
        } else {
            this.appendTreeWalker(countQuery, CountWalker);
            this.unbindUnusedQueryParams(countQuery);
        }

        countQuery.setFirstResult(0).setMaxResults(null);

        return countQuery;
    }

    private unbindUnusedQueryParams(query: Query): void
    {
        const parser            = new Parser(query);
        const parameterMappings = parser.parse().getParameterMappings();
        /** Collection of parameters */
        const parameters = query.getParameters();

        for (const [key, parameter] of parameters.entries()) {
            const parameterName = parameter.getName();

            if (! (isset(parameterMappings[parameterName]) || arrayKeyExists(parameterName, parameterMappings))) {
                delete parameters[key];
            }
        }

        query.setParameters(parameters);
    }

    /**
     * Converts identifiers for the WHERE IN query.
     */
    private convertWhereInIdentifiersToDatabaseValues(identifiers: unknown[]): unknown[]
    {
        const query = this.cloneQuery(this.query);
        query.setHint(Query.HINT_CUSTOM_OUTPUT_WALKER, RootTypeWalker);

        const connection = this.query.getEntityManager().getConnection();
        const type       = query.getSQL();
        assert(isString(type));

        return arrayMap((id: unknown): unknown => connection.convertToDatabaseValue(id, type), identifiers);
    }
}
